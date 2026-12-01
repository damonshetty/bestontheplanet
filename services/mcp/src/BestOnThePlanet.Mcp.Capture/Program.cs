using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using BestOnThePlanet.Mcp.Core;

var repo = FindRepo(AppContext.BaseDirectory);
Environment.SetEnvironmentVariable("MCP_FIXTURE_PATH", Path.Combine(repo, "services", "mcp", "fixtures", "rankings.json"));
Environment.SetEnvironmentVariable("FORECAST_SNAPSHOT_PATH", Path.Combine(repo, "services", "mcp", "fixtures", "forecast-snapshot.json"));

var destination = Path.Combine(repo, "src", "lib", "playground", "replies.json");
var check = args.Contains("--check");
var writeOptions = new JsonSerializerOptions(JsonDefaults.Options) { WriteIndented = true };
var fresh = await BuildAsync(repo, RankingService.CreateDefault());
if (check)
{
    if (!File.Exists(destination))
    {
        Console.Error.WriteLine($"missing {destination}");
        return 1;
    }
    var stored = JsonNode.Parse(File.ReadAllText(destination));
    if (JsonNode.DeepEquals(fresh, stored))
    {
        Console.WriteLine($"playground replies match the MCP server ({destination})");
        return 0;
    }
    Console.Error.WriteLine("playground replies drifted from the MCP server. Re-run without --check and commit src/lib/playground/replies.json.");
    return 1;
}

Directory.CreateDirectory(Path.GetDirectoryName(destination)!);
File.WriteAllText(destination, fresh!.ToJsonString(writeOptions) + "\n");
Console.WriteLine($"wrote {destination}");
return 0;

static async Task<JsonNode> BuildAsync(string repo, RankingService service)
{
    var calls = Calls().ToArray();
    var http = await HttpEnvelopes(repo, calls.Where(call => call.Http).ToArray());
    var replies = new JsonArray();
    foreach (var call in calls)
    {
        var row = new JsonObject
        {
            ["name"] = call.Name,
            ["arguments"] = JsonNode.Parse(call.Arguments.GetRawText()),
        };
        if (call.Http)
            row["envelope"] = JsonNode.Parse(http[Key(call)].GetRawText());
        else
            row["body"] = JsonNode.Parse(JsonDefaults.Serialize(service.Dispatch(call.Name, call.Arguments)));
        replies.Add(row);
    }
    return new JsonObject
    {
        ["source"] = "RankingService.CreateDefault plus the HTTP envelope for empty get_entry, empty compare, and an unknown extra property",
        ["replies"] = replies,
    };
}

static IEnumerable<Call> Calls()
{
    yield return C("search", new { query = "Demo Player A", sport = "snooker" });
    yield return C("search", new { query = "Demo Player A" });
    yield return C("search", new { query = "Demo Chess Player A", sport = "chess" });
    yield return C("search", new { sport = "chess" });
    yield return C("search", new { sport = "cricket" });
    yield return C("search", new { query = "Demo Driver A", sport = "formula-1" });
    yield return C("search", new { query = "Demo Player A", sport = "snooker", list = "ranked" });
    yield return C("search", new { query = "Demo", limit = 2 });
    yield return C("search", new { query = "<script>" });
    yield return C("search", new { query = "Demo Player A", sport = "nosuch" });
    yield return C("search", new { });
    yield return C("get_entry", new { key = "BOTP-DEMO-SNK-A" });
    yield return C("get_entry", new { key = "demo-player-a" });
    yield return C("get_entry", new { key = "BOTP-DEMO-SNK-B" });
    yield return C("get_entry", new { key = "snooker:BOTP-DEMO-SNK-B" });
    yield return C("get_entry", new { key = "BOTP-DEMO-CHS-A" });
    yield return C("get_entry", new { key = "BOTP-DEMO-CRI-A" });
    yield return C("get_entry", new { key = "BOTP-DEMO-F1-A" });
    yield return C("get_entry", new { key = "missing-key" });
    yield return C("get_entry", new { key = "bad key" });
    yield return C("get_entry", new { key = new string('a', 81) });
    yield return C("get_entry", new { }, http: true);
    yield return C("get_entry", new { key = "BOTP-DEMO-SNK-A", extra = "no" }, http: true);
    yield return C("compare", new { keys = new[] { "BOTP-DEMO-SNK-A", "BOTP-DEMO-SNK-B" } });
    yield return C("compare", new { keys = new[] { "BOTP-DEMO-CHS-A", "BOTP-DEMO-CHS-B" } });
    yield return C("compare", new { keys = new[] { "BOTP-DEMO-CRI-A", "BOTP-DEMO-CRI-B" } });
    yield return C("compare", new { keys = new[] { "BOTP-DEMO-SNK-A", "BOTP-DEMO-SNK-B", "BOTP-DEMO-CHS-A", "BOTP-DEMO-CHS-B" } });
    yield return C("compare", new { keys = new[] { "BOTP-DEMO-SNK-A" } });
    yield return C("compare", new { keys = new[] { "BOTP-DEMO-SNK-A", "missing-key" } });
    yield return C("compare", new { keys = new[] { "BOTP-DEMO-SNK-A", "BOTP-DEMO-SNK-A" } });
    yield return C("compare", new { }, http: true);
    yield return C("ask", new { question = "Who is best at chess?" });
    yield return C("ask", new { question = "Who is number one in snooker right now?" });
    yield return C("ask", new { question = "hi" });
    yield return C("ask", new { question = "What are the odds on the next chess match?" });
    yield return C("get_forecast", new { id = "upcoming-chess-01" });
    yield return C("get_forecast", new { id = "missing-forecast" });
    yield return C("get_forecast", new { });
    yield return C("track_record", new { sport = "chess" });
    yield return C("track_record", new { sport = "cricket" });
    yield return C("track_record", new { sport = "snooker" });
    yield return C("track_record", new { });
    yield return C("delete_ranking", new { });
}

static Call C(string name, object args, bool http = false) =>
    new(name, JsonSerializer.SerializeToElement(args, args.GetType(), JsonDefaults.Options), http);

static string Key(Call call) => call.Name + "\n" + call.Arguments.GetRawText();

static async Task<Dictionary<string, JsonElement>> HttpEnvelopes(string repo, Call[] calls)
{
    using var listener = new TcpListener(IPAddress.Loopback, 0);
    listener.Start();
    var port = ((IPEndPoint)listener.LocalEndpoint).Port;
    listener.Stop();

    var dll = Path.Combine(repo, "services", "mcp", "src", "BestOnThePlanet.Mcp.Server", "bin", "Release", "net8.0", "BestOnThePlanet.Mcp.Server.dll");
    if (!File.Exists(dll))
        throw new FileNotFoundException("Build the MCP server in Release before capturing HTTP envelopes.", dll);

    var start = new ProcessStartInfo
    {
        FileName = "dotnet",
        WorkingDirectory = Path.GetDirectoryName(dll)!,
        UseShellExecute = false,
    };
    start.ArgumentList.Add(dll);
    start.ArgumentList.Add("--http");
    start.Environment["MCP_HTTP_BIND"] = "127.0.0.1";
    start.Environment["MCP_HTTP_PORT"] = port.ToString();
    start.Environment["RAG_PROVIDER"] = "mock";
    start.Environment["AZURE_OPENAI_ENABLED"] = "false";
    start.Environment["MCP_FIXTURE_PATH"] = Path.Combine(repo, "services", "mcp", "fixtures", "rankings.json");
    start.Environment["FORECAST_SNAPSHOT_PATH"] = Path.Combine(repo, "services", "mcp", "fixtures", "forecast-snapshot.json");
    start.Environment.Remove("MCP_REQUIRE_TOKEN");

    using var process = Process.Start(start) ?? throw new InvalidOperationException("The MCP server did not start.");
    using var client = new HttpClient { BaseAddress = new Uri($"http://127.0.0.1:{port}") };
    try
    {
        for (var attempt = 0; attempt < 50; attempt++)
        {
            try
            {
                var health = await client.GetAsync("/health");
                if (health.IsSuccessStatusCode) break;
            }
            catch (HttpRequestException)
            {
                await Task.Delay(100);
            }
            if (attempt == 49) throw new TimeoutException("The MCP HTTP server did not become ready.");
        }

        var found = new Dictionary<string, JsonElement>();
        foreach (var call in calls)
        {
            var payload = JsonSerializer.Serialize(new
            {
                jsonrpc = "2.0",
                id = 1,
                method = "tools/call",
                @params = new { name = call.Name, arguments = call.Arguments },
            });
            using var content = new StringContent(payload, Encoding.UTF8, "application/json");
            using var request = new HttpRequestMessage(HttpMethod.Post, "/mcp") { Content = content };
            request.Headers.Accept.ParseAdd("application/json, text/event-stream");
            var response = await client.SendAsync(request);
            var raw = await response.Content.ReadAsStringAsync();
            var data = raw.Split('\n').Select(line => line.Trim()).FirstOrDefault(line => line.StartsWith("data:", StringComparison.Ordinal));
            if (data is null) throw new InvalidOperationException($"No SSE data for {call.Name}: {raw}");
            found[Key(call)] = JsonSerializer.Deserialize<JsonElement>(data["data:".Length..].Trim());
        }
        return found;
    }
    finally
    {
        if (!process.HasExited) process.Kill(entireProcessTree: true);
    }
}

static string FindRepo(string start)
{
    for (var dir = new DirectoryInfo(start); dir is not null; dir = dir.Parent)
    {
        if (File.Exists(Path.Combine(dir.FullName, "services", "mcp", "fixtures", "rankings.json")))
            return dir.FullName;
    }
    throw new DirectoryNotFoundException("Could not find the repository root.");
}

sealed record Call(string Name, JsonElement Arguments, bool Http);
