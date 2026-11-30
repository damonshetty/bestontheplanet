using System.ComponentModel;
using BestOnThePlanet.Mcp.Core;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;

namespace BestOnThePlanet.Mcp.Server;

[McpServerToolType]
public sealed class ForecastTools(RankingService rankings)
{
    [McpServerTool(Name = ToolNames.GetForecast)]
    [Description("Read one locked demonstration forecast by id or match id. Returns model probabilities only. Read-only.")]
    public CallToolResult GetForecast(
        [Description("Forecast id or match id, up to 80 characters.")] string? id = null,
        [Description("Match id, when id is omitted.")] string? matchId = null)
    {
        var payload = new Dictionary<string, object?>();
        if (id is not null) payload["id"] = id;
        if (matchId is not null) payload["matchId"] = matchId;
        return RankingTools.ToResult(rankings.Dispatch(ToolNames.GetForecast, JsonDefaults.SerializeToElement(payload)));
    }

    [McpServerTool(Name = ToolNames.TrackRecord)]
    [Description("Read the scored demonstration track record and calibration. Model probabilities only. Read-only.")]
    public CallToolResult TrackRecord(
        [Description("Optional sport: chess or cricket.")] string? sport = null)
    {
        var payload = new Dictionary<string, object?>();
        if (sport is not null) payload["sport"] = sport;
        return RankingTools.ToResult(rankings.Dispatch(ToolNames.TrackRecord, JsonDefaults.SerializeToElement(payload)));
    }
}
