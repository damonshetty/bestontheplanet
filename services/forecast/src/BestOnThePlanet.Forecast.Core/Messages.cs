using System.Text.Json;
using System.Text.Json.Serialization;

namespace BestOnThePlanet.Forecast.Core;

public static class ResultMessageParser
{
    private static readonly JsonSerializerOptions Options = new()
    {
        PropertyNameCaseInsensitive = true,
        NumberHandling = JsonNumberHandling.AllowReadingFromString,
    };

    public static bool TryParse(string? body, out MatchResultMessage message, out string error)
    {
        message = null!;
        if (string.IsNullOrWhiteSpace(body))
        {
            error = "Message body is empty.";
            return false;
        }

        ResultBody? dto;
        try
        {
            dto = JsonSerializer.Deserialize<ResultBody>(body, Options);
        }
        catch (JsonException)
        {
            error = "Message body is not JSON.";
            return false;
        }

        if (dto is null || string.IsNullOrWhiteSpace(dto.MatchId))
        {
            error = "matchId is required.";
            return false;
        }

        if (!TrySport(dto.Sport, out var sport))
        {
            error = "sport must be chess or cricket.";
            return false;
        }

        if (!TryOutcome(dto.Outcome, out var outcome))
        {
            error = "outcome must be side_a, draw or side_b.";
            return false;
        }

        if (sport == Sport.Cricket && outcome == MatchOutcome.Draw)
        {
            error = "Cricket forecasts are win/loss and cannot be scored as a draw.";
            return false;
        }

        message = new MatchResultMessage(dto.MatchId.Trim(), sport, outcome, dto.FinishedAt);
        error = "";
        return true;
    }

    public static string Serialise(MatchResultMessage message)
    {
        return JsonSerializer.Serialize(new ResultBody
        {
            MatchId = message.MatchId,
            Sport = message.Sport.ToString().ToLowerInvariant(),
            Outcome = message.Outcome switch
            {
                MatchOutcome.SideA => "side_a",
                MatchOutcome.Draw => "draw",
                MatchOutcome.SideB => "side_b",
                _ => "side_b",
            },
            FinishedAt = message.FinishedAt,
        });
    }

    private static bool TrySport(string? value, out Sport sport)
    {
        sport = default;
        if (string.IsNullOrWhiteSpace(value))
        {
            return false;
        }

        if (value.Equals("chess", StringComparison.OrdinalIgnoreCase))
        {
            sport = Sport.Chess;
            return true;
        }

        if (value.Equals("cricket", StringComparison.OrdinalIgnoreCase))
        {
            sport = Sport.Cricket;
            return true;
        }

        return false;
    }

    private static bool TryOutcome(string? value, out MatchOutcome outcome)
    {
        outcome = default;
        if (string.IsNullOrWhiteSpace(value))
        {
            return false;
        }

        switch (value.Trim().ToLowerInvariant())
        {
            case "side_a":
            case "a":
                outcome = MatchOutcome.SideA;
                return true;
            case "draw":
                outcome = MatchOutcome.Draw;
                return true;
            case "side_b":
            case "b":
                outcome = MatchOutcome.SideB;
                return true;
            default:
                return false;
        }
    }

    private sealed class ResultBody
    {
        public string? MatchId { get; set; }

        public string? Sport { get; set; }

        public string? Outcome { get; set; }

        public DateTimeOffset? FinishedAt { get; set; }
    }
}
