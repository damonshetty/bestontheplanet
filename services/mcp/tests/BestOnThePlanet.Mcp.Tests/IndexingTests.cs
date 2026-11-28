using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using BestOnThePlanet.Mcp.Server;

namespace BestOnThePlanet.Mcp.Tests;

public class IndexingTests
{
    [Fact]
    public async Task Public_http_server_is_not_indexed_and_needs_no_token()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        listener.Stop();

        var dll = LocateServerDll();
        var start = new ProcessStartInfo
        {
            FileName = "dotnet",
            WorkingDirectory = Path.GetDirectoryName(dll)!,
            RedirectStandardError = false,
            UseShellExecute = false,
        };
        start.ArgumentList.Add(dll);
        start.ArgumentList.Add("--http");
        start.Environment["MCP_HTTP_BIND"] = "127.0.0.1";
        start.Environment["MCP_HTTP_PORT"] = port.ToString();
        start.Environment["RAG_PROVIDER"] = "mock";
        start.Environment["AZURE_OPENAI_ENABLED"] = "false";
        start.Environment.Remove("MCP_REQUIRE_TOKEN");

        using var process = Process.Start(start) ?? throw new InvalidOperationException("The MCP server did not start.");
        using var client = new HttpClient { BaseAddress = new Uri($"http://127.0.0.1:{port}") };
        try
        {
            HttpResponseMessage? health = null;
            for (var attempt = 0; attempt < 40; attempt++)
            {
                try
                {
                    health = await client.GetAsync("/health");
                    if (health.IsSuccessStatusCode) break;
                }
                catch (HttpRequestException)
                {
                    await Task.Delay(100);
                }
            }

            Assert.NotNull(health);
            Assert.Equal(HttpStatusCode.OK, health.StatusCode);
            AssertNoIndex(health);

            var robots = await client.GetAsync("/robots.txt");
            Assert.Equal(HttpStatusCode.OK, robots.StatusCode);
            AssertNoIndex(robots);
            Assert.Equal("User-agent: *\nDisallow: /\n", (await robots.Content.ReadAsStringAsync()).Replace("\r\n", "\n"));

            var tool = await client.PostAsync("/mcp", new StringContent(
                """{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_forecast","arguments":{"id":"upcoming-chess-01"}}}""",
                System.Text.Encoding.UTF8,
                "application/json"));
            Assert.NotEqual(HttpStatusCode.Unauthorized, tool.StatusCode);
            AssertNoIndex(tool);
        }
        finally
        {
            if (!process.HasExited) process.Kill(entireProcessTree: true);
        }
    }

    [Fact]
    public async Task Oversized_bodies_are_rejected_and_allowed_hosts_are_configurable()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        listener.Stop();

        using var process = StartServer(port, new Dictionary<string, string>
        {
            ["MCP_ALLOWED_HOSTS"] = "127.0.0.1;mcp.bestontheplanet.org",
        });
        using var client = new HttpClient { BaseAddress = new Uri($"http://127.0.0.1:{port}") };
        try
        {
            Assert.True(await WaitForHealth(client));

            var allowed = new HttpRequestMessage(HttpMethod.Get, "/health");
            allowed.Headers.TryAddWithoutValidation("Host", "mcp.bestontheplanet.org");
            var allowedResponse = await client.SendAsync(allowed);
            Assert.Equal(HttpStatusCode.OK, allowedResponse.StatusCode);
            AssertNoIndex(allowedResponse);

            var denied = new HttpRequestMessage(HttpMethod.Get, "/health");
            denied.Headers.TryAddWithoutValidation("Host", "evil.example");
            var deniedResponse = await client.SendAsync(denied);
            Assert.Equal(HttpStatusCode.BadRequest, deniedResponse.StatusCode);

            using var body = new ByteArrayContent(new byte[70 * 1024]);
            body.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/json");
            var oversized = await client.PostAsync("/mcp", body);
            Assert.Equal(HttpStatusCode.RequestEntityTooLarge, oversized.StatusCode);
            AssertNoIndex(oversized);

            var health = await client.GetAsync("/health");
            Assert.Equal(HttpStatusCode.OK, health.StatusCode);
        }
        finally
        {
            if (!process.HasExited) process.Kill(entireProcessTree: true);
        }
    }

    [Fact]
    public void Loopback_stays_allowed_when_the_public_host_is_configured_alone()
    {
        Assert.Equal(
            "mcp.bestontheplanet.org;localhost;127.0.0.1;[::1]",
            LoopbackHosts.Ensure("mcp.bestontheplanet.org"));
    }

    [Fact]
    public async Task Health_on_loopback_stays_up_when_the_allow_list_omits_it()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        listener.Stop();

        using var process = StartServer(port, new Dictionary<string, string>
        {
            ["MCP_ALLOWED_HOSTS"] = "mcp.bestontheplanet.org",
        });
        using var client = new HttpClient { BaseAddress = new Uri($"http://127.0.0.1:{port}") };
        try
        {
            Assert.True(await WaitForHealth(client));
            var probe = await client.GetAsync("/health");
            Assert.Equal(HttpStatusCode.OK, probe.StatusCode);

            var denied = new HttpRequestMessage(HttpMethod.Get, "/health");
            denied.Headers.TryAddWithoutValidation("Host", "evil.example");
            Assert.Equal(HttpStatusCode.BadRequest, (await client.SendAsync(denied)).StatusCode);
        }
        finally
        {
            if (!process.HasExited) process.Kill(entireProcessTree: true);
        }
    }

    private static Process StartServer(int port, IReadOnlyDictionary<string, string>? extra = null)
    {
        var dll = LocateServerDll();
        var start = new ProcessStartInfo
        {
            FileName = "dotnet",
            WorkingDirectory = Path.GetDirectoryName(dll)!,
            RedirectStandardError = false,
            UseShellExecute = false,
        };
        start.ArgumentList.Add(dll);
        start.ArgumentList.Add("--http");
        start.Environment["MCP_HTTP_BIND"] = "127.0.0.1";
        start.Environment["MCP_HTTP_PORT"] = port.ToString();
        start.Environment["RAG_PROVIDER"] = "mock";
        start.Environment["AZURE_OPENAI_ENABLED"] = "false";
        start.Environment.Remove("MCP_REQUIRE_TOKEN");
        if (extra is not null)
        {
            foreach (var pair in extra) start.Environment[pair.Key] = pair.Value;
        }

        return Process.Start(start) ?? throw new InvalidOperationException("The MCP server did not start.");
    }

    private static async Task<bool> WaitForHealth(HttpClient client)
    {
        for (var attempt = 0; attempt < 40; attempt++)
        {
            try
            {
                var health = await client.GetAsync("/health");
                if (health.IsSuccessStatusCode) return true;
            }
            catch (HttpRequestException)
            {
                await Task.Delay(100);
            }
        }

        return false;
    }

    private static void AssertNoIndex(HttpResponseMessage response)
    {
        Assert.Equal("noindex, nofollow", Assert.Single(response.Headers.GetValues("X-Robots-Tag")));
    }

    private static string LocateServerDll()
    {
        var configuration = AppContext.BaseDirectory.Contains($"{Path.DirectorySeparatorChar}Release{Path.DirectorySeparatorChar}", StringComparison.Ordinal)
            ? "Release"
            : "Debug";
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null)
        {
            var candidate = Path.Combine(dir.FullName, "src", "BestOnThePlanet.Mcp.Server", "bin", configuration, "net8.0", "BestOnThePlanet.Mcp.Server.dll");
            if (File.Exists(candidate)) return candidate;
            dir = dir.Parent;
        }

        throw new FileNotFoundException("The MCP server was not built.");
    }
}
