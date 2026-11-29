using System.Text.Json;
using System.Text.Json.Nodes;
using BestOnThePlanet.Mcp.Core;

var repo = FindRepo(AppContext.BaseDirectory);
Environment.SetEnvironmentVariable("MCP_FIXTURE_PATH", Path.Combine(repo, "services", "mcp", "fixtures", "rankings.json"));
Environment.SetEnvironmentVariable("FORECAST_SNAPSHOT_PATH", Path.Combine(repo, "services", "forecast", "snapshot", "public.json"));

var destination = Path.Combine(repo, "src", "lib", "playground", "replies.json");
var check = args.Contains("--check");
var writeOptions = new JsonSerializerOptions(JsonDefaults.Options) { WriteIndented = true };
var fresh = JsonSerializer.SerializeToNode(Build(RankingService.CreateDefault()), writeOptions);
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

static object Build(RankingService service)
{
    var replies = Calls().Select(call =>
    {
        var outcome = service.Dispatch(call.Name, call.Arguments);
        return new
        {
            name = call.Name,
            arguments = call.Arguments,
            body = JsonSerializer.Deserialize<JsonElement>(JsonDefaults.Serialize(outcome)),
        };
    }).ToArray();
    return new { source = "RankingService.CreateDefault", replies };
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
    yield return C("get_entry", new { });
    yield return C("get_entry", new { key = "BOTP-DEMO-SNK-A", extra = "no" });
    yield return C("compare", new { keys = new[] { "BOTP-DEMO-SNK-A", "BOTP-DEMO-SNK-B" } });
    yield return C("compare", new { keys = new[] { "BOTP-DEMO-CHS-A", "BOTP-DEMO-CHS-B" } });
    yield return C("compare", new { keys = new[] { "BOTP-DEMO-CRI-A", "BOTP-DEMO-CRI-B" } });
    yield return C("compare", new { keys = new[] { "BOTP-DEMO-SNK-A", "BOTP-DEMO-SNK-B", "BOTP-DEMO-CHS-A", "BOTP-DEMO-CHS-B" } });
    yield return C("compare", new { keys = new[] { "BOTP-DEMO-SNK-A" } });
    yield return C("compare", new { keys = new[] { "BOTP-DEMO-SNK-A", "missing-key" } });
    yield return C("compare", new { keys = new[] { "BOTP-DEMO-SNK-A", "BOTP-DEMO-SNK-A" } });
    yield return C("compare", new { });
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

static Call C(string name, object args) => new(name, JsonSerializer.SerializeToElement(args, args.GetType(), JsonDefaults.Options));

static string FindRepo(string start)
{
    for (var dir = new DirectoryInfo(start); dir is not null; dir = dir.Parent)
    {
        if (File.Exists(Path.Combine(dir.FullName, "services", "mcp", "fixtures", "rankings.json")))
            return dir.FullName;
    }
    throw new DirectoryNotFoundException("Could not find the repository root.");
}

sealed record Call(string Name, JsonElement Arguments);
