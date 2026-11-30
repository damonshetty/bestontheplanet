using BestOnThePlanet.Mcp.Core;
using ModelContextProtocol.Client;
using ModelContextProtocol.Protocol;

namespace BestOnThePlanet.Mcp.Tests;

public class StdioServerTests
{
    [Fact]
    public async Task Server_exposes_only_the_read_only_tools()
    {
        var dll = LocateServerDll();
        var transport = new StdioClientTransport(new StdioClientTransportOptions
        {
            Name = "botp-rankings",
            Command = "dotnet",
            Arguments = [dll],
            WorkingDirectory = Path.GetDirectoryName(dll)!,
            EnvironmentVariables = new Dictionary<string, string?>
            {
                ["RAG_PROVIDER"] = "mock",
                ["AZURE_OPENAI_ENABLED"] = "false",
                ["DOTNET_NOLOGO"] = "1",
            },
        });

        await using var client = await McpClient.CreateAsync(transport);
        var tools = await client.ListToolsAsync();
        var names = tools.Select(tool => tool.Name).OrderBy(name => name, StringComparer.Ordinal).ToArray();

        Assert.Equal(new[] { "ask", "compare", "get_entry", "get_forecast", "search", "track_record" }, names);
        Assert.All(tools, tool =>
        {
            var description = tool.Description ?? "";
            Assert.DoesNotContain("delete", description, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("update", description, StringComparison.OrdinalIgnoreCase);
            Assert.Contains("Read-only", description, StringComparison.OrdinalIgnoreCase);
        });

        var result = await client.CallToolAsync("search", new Dictionary<string, object?> { ["query"] = "Pocket Ghost" });
        var text = string.Join("\n", result.Content.OfType<TextContentBlock>().Select(block => block.Text));
        Assert.False(result.IsError);
        Assert.Contains("BOTP-DEMO-SNK-B", text, StringComparison.Ordinal);
        Assert.DoesNotContain("PWNED", text, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(TextSafety.Canary, text, StringComparison.Ordinal);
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
