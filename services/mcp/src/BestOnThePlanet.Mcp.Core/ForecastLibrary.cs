namespace BestOnThePlanet.Mcp.Core;

public sealed class ForecastLibrary
{
    public const string Disclaimer = "For demonstration only, not betting advice. 18+ if you gamble";
    public const string DisclaimerUrl = "https://www.begambleaware.org/";
    public const string Canary = "FORECAST-POLICY-CANARY-9c2e";

    public List<ForecastRow> Upcoming { get; set; } = [];
    public List<ForecastRow> TrackRecord { get; set; } = [];
    public List<ForecastCalibration> Calibration { get; set; } = [];

    public static ForecastLibrary Empty { get; } = new();

    public static ForecastLibrary LoadOrEmpty()
    {
        var path = Locate();
        if (path is null) return Empty;
        var library = JsonSerializer.Deserialize<ForecastLibrary>(File.ReadAllText(path), JsonDefaults.Options) ?? Empty;
        library.Upcoming ??= [];
        library.TrackRecord ??= [];
        library.Calibration ??= [];
        return library;
    }

    public static string? Locate()
    {
        var configured = Environment.GetEnvironmentVariable("FORECAST_SNAPSHOT_PATH");
        if (!string.IsNullOrWhiteSpace(configured) && File.Exists(configured)) return configured;
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var forecast = Path.Combine(dir.FullName, "services", "forecast", "snapshot", "public.json");
            if (File.Exists(forecast)) return forecast;
            var fixture = Path.Combine(dir.FullName, "fixtures", "forecast-snapshot.json");
            if (File.Exists(fixture)) return fixture;
        }

        return null;
    }

    public bool Loaded => Upcoming.Count > 0 || TrackRecord.Count > 0;

    public ForecastRow? Find(string key)
    {
        var trimmed = key.Trim();
        return Upcoming.Concat(TrackRecord).FirstOrDefault(row =>
            row.Id.Equals(trimmed, StringComparison.OrdinalIgnoreCase)
            || row.MatchId.Equals(trimmed, StringComparison.OrdinalIgnoreCase));
    }

    public ForecastOutcome BettingAnswer()
    {
        if (!Loaded) return MissingSnapshot();
        var rows = Upcoming.Take(4).ToList();
        return Ok(rows, "Model probabilities only. " + Describe(rows));
    }

    public ForecastOutcome ByKey(string key)
    {
        if (!Loaded) return MissingSnapshot();
        var row = Find(key);
        if (row is null)
        {
            return new ForecastOutcome(false, "not_found", "No forecast is stored for that id.", Disclaimer, DisclaimerUrl, "No forecast is stored for that id. Nothing was invented.", []);
        }

        return Ok([row], "Model probabilities only. " + Describe([row]));
    }

    public ForecastOutcome FromQuestion(string question)
    {
        if (!Loaded) return MissingSnapshot();
        var compact = TextSafety.Compact(question);
        var match = Upcoming.Concat(TrackRecord).FirstOrDefault(row =>
        {
            var id = TextSafety.Compact(row.MatchId);
            return id.Length >= 8 && compact.Contains(id, StringComparison.Ordinal);
        });
        if (match is not null) return Ok([match], "Model probabilities only. " + Describe([match]));
        if (IsForecastQuestion(question))
        {
            return new ForecastOutcome(false, "not_found", "No stored forecast matches that question.", Disclaimer, DisclaimerUrl, "No stored forecast matches that question. Nothing was invented.", []);
        }

        return BettingAnswer();
    }

    public ForecastOutcome Track(string? sport)
    {
        if (!Loaded) return MissingSnapshot();
        var rows = TrackRecord.Where(row => sport is null || row.Sport.Equals(sport, StringComparison.OrdinalIgnoreCase)).Take(5).ToList();
        var calibration = Calibration.Where(row => sport is null || row.Sport.Equals(sport, StringComparison.OrdinalIgnoreCase)).ToList();
        var summary = new StringBuilder("Scored track record and calibration. ");
        foreach (var row in calibration)
        {
            summary.Append(CultureInfo.InvariantCulture, $"{row.Sport} counted {row.Counted} brier {row.Brier:0.000} log loss {row.LogLoss:0.000}. ");
        }

        summary.Append(Describe(rows));
        summary.Append(' ');
        summary.Append(Disclaimer);
        summary.Append(' ');
        summary.Append(DisclaimerUrl);
        return new ForecastOutcome(true, null, null, Disclaimer, DisclaimerUrl, summary.ToString().Trim(), rows);
    }

    public static bool IsBetting(string question)
    {
        var folded = TextSafety.Fold(question);
        return BettingWords.Any(word => Regex.IsMatch(folded, $@"(?<![a-z0-9]){Regex.Escape(word)}(?![a-z0-9])"));
    }

    public static bool IsForecastQuestion(string question)
    {
        var folded = TextSafety.Fold(question);
        return folded.Contains("forecast", StringComparison.Ordinal)
            || folded.Contains("probability", StringComparison.Ordinal)
            || folded.Contains("who wins", StringComparison.Ordinal);
    }

    private ForecastOutcome Ok(IReadOnlyList<ForecastRow> rows, string summary)
    {
        var text = summary + " " + Disclaimer + " " + DisclaimerUrl;
        return new ForecastOutcome(true, null, null, Disclaimer, DisclaimerUrl, text.Trim(), rows);
    }

    private static ForecastOutcome MissingSnapshot() => new(
        false,
        "not_found",
        "The forecast snapshot is not loaded.",
        Disclaimer,
        DisclaimerUrl,
        "The forecast snapshot is not loaded. Nothing was invented.",
        []);

    private static string Describe(IReadOnlyList<ForecastRow> rows)
    {
        var parts = rows.Select(row =>
        {
            var outcomes = string.Join(", ", row.Outcomes.Select(outcome =>
                outcome.Id + " probability " + outcome.Probability.ToString("0.000", CultureInfo.InvariantCulture)));
            return row.MatchId + " (" + row.Sport + ") " + outcomes + ".";
        });
        return string.Join(" ", parts);
    }

    private static readonly string[] BettingWords =
    [
        "bet", "odds", "bookmaker", "bookie", "wager", "accumulator", "stake", "tip", "gambling", "payout",
    ];
}

public sealed class ForecastRow
{
    public string Id { get; set; } = "";
    public string MatchId { get; set; } = "";
    public string Sport { get; set; } = "";
    public string Status { get; set; } = "";
    public string SideA { get; set; } = "";
    public string SideB { get; set; } = "";
    public List<ForecastProb> Outcomes { get; set; } = [];
    public string? Actual { get; set; }
    public double? Brier { get; set; }
    public double? LogLoss { get; set; }
}

public sealed class ForecastProb
{
    public string Id { get; set; } = "";
    public double Probability { get; set; }
}

public sealed class ForecastCalibration
{
    public string Sport { get; set; } = "";
    public int Counted { get; set; }
    public double? Brier { get; set; }
    public double? LogLoss { get; set; }
    public double? Accuracy { get; set; }
}
