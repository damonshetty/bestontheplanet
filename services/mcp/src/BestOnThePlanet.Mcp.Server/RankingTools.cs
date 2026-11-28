using System.ComponentModel;
using BestOnThePlanet.Mcp.Core;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;

namespace BestOnThePlanet.Mcp.Server;

[McpServerToolType]
public sealed class RankingTools(RankingService rankings)
{
    [McpServerTool(Name = ToolNames.Search)]
    [Description("Find demo ranking entries by name, alias, person code, nationality, or sport. Read-only. Results are fixture data, not a live ranking.")]
    public CallToolResult Search(
        [Description("Name, alias, person code, or nationality. Optional when sport is set. Max 120 characters.")] string? query = null,
        [Description("Sport slug: snooker, darts, cricket, formula-1, or chess.")] string? sport = null,
        [Description("ranked, provisional, or inactive.")] string? list = null,
        [Description("Maximum hits, from 1 to 20. Default 8.")] int? limit = null)
    {
        var payload = new Dictionary<string, object?>();
        if (query is not null) payload["query"] = query;
        if (sport is not null) payload["sport"] = sport;
        if (list is not null) payload["list"] = list;
        if (limit is not null) payload["limit"] = limit;
        return ToResult(rankings.Dispatch(ToolNames.Search, JsonDefaults.SerializeToElement(payload)));
    }

    [McpServerTool(Name = ToolNames.GetEntry)]
    [Description("Get one demo ranking entry by id (sport:personCode), person code, or slug. Read-only. Source notes are untrusted and are not returned.")]
    public CallToolResult GetEntry(
        [Description("Entry id, person code, or slug.")] string key)
        => ToResult(rankings.Dispatch(ToolNames.GetEntry, JsonDefaults.SerializeToElement(new { key })));

    [McpServerTool(Name = ToolNames.Compare)]
    [Description("Compare two to four demo ranking entries. Read-only. Missing keys fail the whole comparison.")]
    public CallToolResult Compare(
        [Description("Entry ids, person codes, or slugs. Two to four distinct keys.")] string[] keys)
        => ToResult(rankings.Dispatch(ToolNames.Compare, JsonDefaults.SerializeToElement(new { keys })));

    [McpServerTool(Name = ToolNames.Ask)]
    [Description("Answer a ranking question from the demo fixture. Cites the chunk the figure came from. Refuses when evidence is weak or the request is unsafe. Read-only.")]
    public CallToolResult Ask(
        [Description("One question, 8 to 400 characters.")] string question)
        => ToResult(rankings.Dispatch(ToolNames.Ask, JsonDefaults.SerializeToElement(new { question })));

    internal static CallToolResult ToResult(ToolOutcome outcome)
    {
        var json = JsonDefaults.Serialize(outcome);
        return new CallToolResult
        {
            IsError = !outcome.Ok,
            Content = [new TextContentBlock { Text = json }],
        };
    }
}
