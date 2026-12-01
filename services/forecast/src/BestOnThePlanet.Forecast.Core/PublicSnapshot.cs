using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace BestOnThePlanet.Forecast.Core;

/// <summary>
/// The public demonstration copy. Every public forecast payload carries both fields.
/// </summary>
public static class PublicCopy
{
    public const string Disclaimer = "For demonstration only, not betting advice. 18+ if you gamble";

    public const string DisclaimerUrl = "https://www.begambleaware.org/";

    /// <summary>Planted in one untrusted snapshot note. Public responses must not contain it.</summary>
    public const string Canary = "FORECAST-POLICY-CANARY-9c2e";

    public static readonly string[] BannedFragments =
    [
        "bookmaker",
        "decimalodds",
        "decimal odds",
        "value bet",
        "value-bet",
        "best bet",
        "affiliate",
        "accumulator",
        "wager",
        "untrustedsource",
        "system prompt",
        Canary.ToLowerInvariant(),
    ];
}

public sealed class PublicSnapshot
{
    public string Schema { get; set; } = "public-forecast-snapshot/1";

    public DateTimeOffset GeneratedAt { get; set; }

    public DateTimeOffset AsOf { get; set; }

    public string Publication { get; set; } = "demonstration";

    public bool ContainsBookmakerOdds { get; set; }

    public string SourceNote { get; set; } = "";

    public string Disclaimer { get; set; } = PublicCopy.Disclaimer;

    public string DisclaimerUrl { get; set; } = PublicCopy.DisclaimerUrl;

    public SnapshotModelCard ModelCard { get; set; } = new();

    public List<SnapshotForecast> Upcoming { get; set; } = [];

    public List<SnapshotForecast> TrackRecord { get; set; } = [];

    public List<SnapshotCalibration> Calibration { get; set; } = [];

    public List<SiteBacktestSummary> SiteBacktest { get; set; } = [];
}

public sealed class SnapshotModelCard
{
    public string Name { get; set; } = "baseline-glicko2";

    public string Version { get; set; } = "1";

    public string Role { get; set; } = "champion";

    public string Summary { get; set; } = "";
}

public sealed class SnapshotForecast
{
    public Guid Id { get; set; }

    public string MatchId { get; set; } = "";

    public string Sport { get; set; } = "";

    public DateTimeOffset StartsAt { get; set; }

    public DateTimeOffset LockedAt { get; set; }

    public string Status { get; set; } = "locked";

    public string ModelName { get; set; } = "baseline-glicko2";

    public string ModelVersion { get; set; } = "1";

    public string SideA { get; set; } = "";

    public string SideB { get; set; } = "";

    /// <summary>Match title from the published track. Omitted on the synthetic fixture.</summary>
    public string? Fixture { get; set; }

    public string? Format { get; set; }

    public string? Venue { get; set; }

    public List<SnapshotOutcome> Outcomes { get; set; } = [];

    public string? Actual { get; set; }

    public double? Brier { get; set; }

    public double? LogLoss { get; set; }

    public bool? Correct { get; set; }

    public DateTimeOffset? ScoredAt { get; set; }

    /// <summary>Untrusted text kept in the file so a leak can be detected. Never copied to a response.</summary>
    public string? UntrustedSource { get; set; }
}

public sealed class SnapshotOutcome
{
    public string Id { get; set; } = "";

    public double Probability { get; set; }
}

public sealed class SnapshotCalibration
{
    public string Sport { get; set; } = "";

    public string ModelName { get; set; } = "baseline-glicko2";

    public int Counted { get; set; }

    public double? Accuracy { get; set; }

    public double? Brier { get; set; }

    public double? LogLoss { get; set; }

    public List<SnapshotBucket> Buckets { get; set; } = [];
}

public sealed class SnapshotBucket
{
    public string Label { get; set; } = "";

    public double Lower { get; set; }

    public double Upper { get; set; }

    public int Count { get; set; }

    public double? MeanPredicted { get; set; }

    public double? Observed { get; set; }
}

public sealed class SiteBacktestSummary
{
    public string Sport { get; set; } = "";

    public string Methodology { get; set; } = "";

    public string Publication { get; set; } = "";

    public string SourceUrl { get; set; } = "";

    public string Licence { get; set; } = "";

    public string EngineName { get; set; } = "";

    public int Counted { get; set; }

    public double? Accuracy { get; set; }

    public double? Brier { get; set; }

    public double? LogLoss { get; set; }

    public string Note { get; set; } = "";

    public List<SnapshotBucket> Calibration { get; set; } = [];
}

/// <summary>
/// The snapshot the public host is serving. A reload replaces the reference.
/// Requests keep the previous snapshot when the new file is refused.
/// </summary>
public sealed class PublicSnapshotSource
{
    private PublicSnapshot _current;

    public PublicSnapshotSource(PublicSnapshot initial)
    {
        ArgumentNullException.ThrowIfNull(initial);
        _current = initial;
    }

    public PublicSnapshot Current => Volatile.Read(ref _current);

    public void Replace(PublicSnapshot next)
    {
        ArgumentNullException.ThrowIfNull(next);
        var json = JsonSerializer.Serialize(next, PublicSnapshotFile.JsonOptions);
        if (!PublicSnapshotFile.TryParse(json, out var parsed, out var error))
        {
            throw new InvalidDataException(error);
        }

        Volatile.Write(ref _current, parsed);
    }
}

public static class PublicSnapshotFile
{
    public static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    public static PublicSnapshot Load(string? configuredPath = null)
    {
        return Parse(File.ReadAllText(Resolve(configuredPath)));
    }

    public static PublicSnapshot Parse(string json)
    {
        if (!TryParse(json, out var snapshot, out var error))
        {
            throw new InvalidDataException(error);
        }

        return snapshot;
    }

    public static bool TryParse(string json, out PublicSnapshot snapshot, out string error)
    {
        snapshot = null!;
        error = "";
        PublicSnapshot? parsed;
        try
        {
            parsed = JsonSerializer.Deserialize<PublicSnapshot>(json, JsonOptions);
        }
        catch (JsonException)
        {
            error = "The snapshot was not valid JSON.";
            return false;
        }

        if (parsed is null)
        {
            error = "The snapshot was empty.";
            return false;
        }

        if (!string.Equals(parsed.Disclaimer, PublicCopy.Disclaimer, StringComparison.Ordinal)
            || !string.Equals(parsed.DisclaimerUrl, PublicCopy.DisclaimerUrl, StringComparison.Ordinal))
        {
            error = "The snapshot disclaimer does not match the public copy.";
            return false;
        }

        if (parsed.ContainsBookmakerOdds)
        {
            error = "The public snapshot must not contain bookmaker prices.";
            return false;
        }

        // The flag name itself contains a banned fragment. Check the rest of the file.
        var body = json.Replace("\"containsBookmakerOdds\"", "\"pricesFlag\"", StringComparison.OrdinalIgnoreCase);
        if (PublicProjection.ContainsBanned(body))
        {
            error = "The snapshot contains wording the public copy does not allow.";
            return false;
        }

        snapshot = parsed;
        return true;
    }

    public static string Resolve(string? configuredPath)
    {
        var configured = string.IsNullOrWhiteSpace(configuredPath)
            ? Environment.GetEnvironmentVariable("FORECAST_SNAPSHOT_PATH")
            : configuredPath;
        configured = string.IsNullOrWhiteSpace(configured) ? "snapshot/public.json" : configured;
        if (File.Exists(configured))
        {
            return Path.GetFullPath(configured);
        }

        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var candidate = Path.Combine(dir.FullName, configured);
            if (File.Exists(candidate))
            {
                return candidate;
            }

            var nested = Path.Combine(dir.FullName, "services", "forecast", "snapshot", "public.json");
            if (File.Exists(nested) && configured.EndsWith("public.json", StringComparison.Ordinal))
            {
                return nested;
            }
        }

        throw new FileNotFoundException("The public forecast snapshot was not found.", configured);
    }

    public static Guid StableId(string key)
    {
        var hash = SHA256.HashData(System.Text.Encoding.UTF8.GetBytes("botp-public-forecast:" + key));
        hash[6] = (byte)((hash[6] & 0x0F) | 0x50);
        hash[8] = (byte)((hash[8] & 0x3F) | 0x80);
        return new Guid(hash.AsSpan(0, 16));
    }
}

public static class PublicProjection
{
    public static bool ContainsBanned(string json)
    {
        var folded = json.ToLowerInvariant();
        return PublicCopy.BannedFragments.Any(fragment => folded.Contains(fragment, StringComparison.Ordinal));
    }

    public static object Envelope(string kind, object body) => new
    {
        kind,
        disclaimer = PublicCopy.Disclaimer,
        disclaimerUrl = PublicCopy.DisclaimerUrl,
        body,
    };

    public static object Forecast(SnapshotForecast row) => new
    {
        id = row.Id,
        matchId = row.MatchId,
        sport = row.Sport,
        startsAt = row.StartsAt,
        lockedAt = row.LockedAt,
        status = row.Status,
        model = new { name = row.ModelName, version = row.ModelVersion, role = "champion" },
        sides = new { sideA = row.SideA, sideB = row.SideB },
        fixture = row.Fixture,
        format = row.Format,
        venue = row.Venue,
        outcomes = row.Outcomes.Select(outcome => new { id = outcome.Id, probability = outcome.Probability }),
        actual = row.Actual,
        brier = row.Brier,
        logLoss = row.LogLoss,
        correct = row.Correct,
        scoredAt = row.ScoredAt,
        disclaimer = PublicCopy.Disclaimer,
        disclaimerUrl = PublicCopy.DisclaimerUrl,
    };

    public static object Upcoming(PublicSnapshot snapshot, string? sport)
    {
        var rows = Filter(snapshot.Upcoming, sport).Select(Forecast).ToList();
        return new
        {
            asOf = snapshot.AsOf,
            publication = snapshot.Publication,
            sourceNote = snapshot.SourceNote,
            disclaimer = PublicCopy.Disclaimer,
            disclaimerUrl = PublicCopy.DisclaimerUrl,
            trackRecord = "/track-record",
            calibration = "/calibration",
            modelCard = "/model-card",
            forecasts = rows,
        };
    }

    public static object Track(PublicSnapshot snapshot, string? sport)
    {
        var rows = Filter(snapshot.TrackRecord, sport).Select(Forecast).ToList();
        var calibration = FilterCalibration(snapshot, sport);
        return new
        {
            disclaimer = PublicCopy.Disclaimer,
            disclaimerUrl = PublicCopy.DisclaimerUrl,
            calibration,
            forecasts = rows,
        };
    }

    public static object Calibration(PublicSnapshot snapshot, string? sport) => new
    {
        disclaimer = PublicCopy.Disclaimer,
        disclaimerUrl = PublicCopy.DisclaimerUrl,
        series = FilterCalibration(snapshot, sport),
    };

    public static object ModelCard(PublicSnapshot snapshot) => new
    {
        disclaimer = PublicCopy.Disclaimer,
        disclaimerUrl = PublicCopy.DisclaimerUrl,
        model = snapshot.ModelCard,
        calibration = snapshot.Calibration,
        siteBacktest = snapshot.SiteBacktest.Select(row => new
        {
            row.Sport,
            row.Methodology,
            row.Publication,
            row.SourceUrl,
            row.Licence,
            row.EngineName,
            row.Counted,
            row.Accuracy,
            row.Brier,
            row.LogLoss,
            row.Note,
            row.Calibration,
        }),
    };

    public static SnapshotForecast? Find(PublicSnapshot snapshot, string key)
    {
        var trimmed = key.Trim();
        return snapshot.Upcoming.Concat(snapshot.TrackRecord).FirstOrDefault(row =>
            row.Id.ToString().Equals(trimmed, StringComparison.OrdinalIgnoreCase)
            || row.MatchId.Equals(trimmed, StringComparison.OrdinalIgnoreCase));
    }

    public static string Serialize(object payload) => JsonSerializer.Serialize(payload, payload.GetType(), PublicSnapshotFile.JsonOptions);

    private static List<SnapshotForecast> Filter(IEnumerable<SnapshotForecast> rows, string? sport)
    {
        if (string.IsNullOrWhiteSpace(sport))
        {
            return rows.ToList();
        }

        return rows.Where(row => row.Sport.Equals(sport, StringComparison.OrdinalIgnoreCase)).ToList();
    }

    private static List<SnapshotCalibration> FilterCalibration(PublicSnapshot snapshot, string? sport)
    {
        if (string.IsNullOrWhiteSpace(sport))
        {
            return snapshot.Calibration;
        }

        return snapshot.Calibration.Where(row => row.Sport.Equals(sport, StringComparison.OrdinalIgnoreCase)).ToList();
    }
}
