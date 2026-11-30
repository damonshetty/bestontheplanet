using System.Globalization;
using System.Text.Json;
using BestOnThePlanet.Forecast.Core;

namespace BestOnThePlanet.Forecast.Infrastructure;

public static class ForecastPaths
{
    public static string Resolve(string configured)
    {
        if (string.IsNullOrWhiteSpace(configured))
        {
            return configured;
        }

        if (Path.IsPathRooted(configured) && (File.Exists(configured) || Directory.Exists(configured)))
        {
            return configured;
        }

        var direct = Path.GetFullPath(configured);
        if (File.Exists(direct) || Directory.Exists(direct))
        {
            return direct;
        }

        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var candidate = Path.Combine(dir.FullName, configured);
            if (File.Exists(candidate) || Directory.Exists(candidate))
            {
                return candidate;
            }
        }

        return configured;
    }
}

public sealed class JsonMatchCatalog(string path) : IMatchCatalog
{
    private readonly Lazy<IReadOnlyList<HistoricalMatch>> _matches = new(() => Load(path));

    public Task<bool> IsTrainingMatchAsync(string matchId, CancellationToken cancellationToken) =>
        Task.FromResult(_matches.Value.Any(match => match.MatchId.Equals(matchId, StringComparison.Ordinal)));

    public Task<IReadOnlyList<HistoricalMatch>> LoadAsync(CancellationToken cancellationToken) =>
        Task.FromResult(_matches.Value);

    public static IReadOnlyList<HistoricalMatch> Load(string path)
    {
        var resolved = ForecastPaths.Resolve(path);
        if (!File.Exists(resolved))
        {
            return [];
        }

        using var document = JsonDocument.Parse(File.ReadAllText(resolved));
        if (!document.RootElement.TryGetProperty("matches", out var matches))
        {
            return [];
        }

        return matches.EnumerateArray().Select(HistoryMapping.ReadMatch).ToList();
    }
}

public sealed class CsvMatchCatalog(string path) : IMatchCatalog
{
    public Task<bool> IsTrainingMatchAsync(string matchId, CancellationToken cancellationToken) =>
        Task.FromResult(Load().Any(match => match.MatchId.Equals(matchId, StringComparison.Ordinal)));

    public Task<IReadOnlyList<HistoricalMatch>> LoadAsync(CancellationToken cancellationToken) =>
        Task.FromResult(Load());

    public IReadOnlyList<HistoricalMatch> Load()
    {
        var resolved = ForecastPaths.Resolve(path);
        if (!File.Exists(resolved))
        {
            return [];
        }

        return HistoryMapping.ReadCsv(File.ReadAllText(resolved));
    }
}

public sealed class JsonRatingSource(string path) : IRatingSource
{
    private readonly Lazy<IReadOnlyList<RatedPlayer>> _players = new(() => Load(path));

    public Task<SideState?> FindAsync(Sport sport, string sideId, CancellationToken cancellationToken)
    {
        var player = _players.Value.FirstOrDefault(candidate =>
            candidate.Sport == sport && candidate.State.Id.Equals(sideId, StringComparison.OrdinalIgnoreCase));
        return Task.FromResult(player?.State);
    }

    public static IReadOnlyList<RatedPlayer> Load(string path)
    {
        var resolved = ForecastPaths.Resolve(path);
        if (!File.Exists(resolved))
        {
            return [];
        }

        using var document = JsonDocument.Parse(File.ReadAllText(resolved));
        if (!document.RootElement.TryGetProperty("ratings", out var ratings))
        {
            return [];
        }

        return ratings.EnumerateArray().Select(element =>
        {
            var sport = HistoryMapping.SportOf(element.GetProperty("sport").GetString());
            var state = new SideState(
                element.GetProperty("id").GetString() ?? "",
                element.GetProperty("rating").GetDouble(),
                element.GetProperty("rd").GetDouble(),
                element.TryGetProperty("sigma", out var sigma) ? sigma.GetDouble() : 0.06,
                element.TryGetProperty("form", out var form) ? form.GetDouble() : 0.5);
            return new RatedPlayer(sport, state);
        }).ToList();
    }
}

public sealed class ChainedRatingSource(IReadOnlyList<IRatingSource> sources) : IRatingSource
{
    public async Task<SideState?> FindAsync(Sport sport, string sideId, CancellationToken cancellationToken)
    {
        foreach (var source in sources)
        {
            var found = await source.FindAsync(sport, sideId, cancellationToken);
            if (found is not null)
            {
                return found;
            }
        }

        return null;
    }
}

public static class HistoryMapping
{
    public static HistoricalMatch ReadMatch(JsonElement element)
    {
        var sport = SportOf(element.GetProperty("sport").GetString());
        var home = HomeOf(element.GetProperty("home").GetString());
        var white = WhiteOf(element.GetProperty("white").GetString());
        return new HistoricalMatch(
            element.GetProperty("matchId").GetString() ?? "",
            sport,
            element.GetProperty("startsAt").GetDateTimeOffset(),
            new MatchFeatures(sport, Side(element.GetProperty("sideA")), Side(element.GetProperty("sideB")), home, white),
            OutcomeOf(element.GetProperty("outcome").GetString()));
    }

    public static IReadOnlyList<HistoricalMatch> ReadCsv(string csv)
    {
        var lines = csv.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (lines.Length <= 1)
        {
            return [];
        }

        var matches = new List<HistoricalMatch>();
        foreach (var line in lines.Skip(1))
        {
            var cells = line.Split(',');
            if (cells.Length < 16)
            {
                throw new FormatException("A history CSV row needs 16 columns.");
            }

            var sport = SportOf(cells[1]);
            var features = new MatchFeatures(
                sport,
                new SideState(cells[3], Double(cells[4]), Double(cells[5]), Double(cells[6]), Double(cells[7])),
                new SideState(cells[8], Double(cells[9]), Double(cells[10]), Double(cells[11]), Double(cells[12])),
                HomeOf(cells[13]),
                WhiteOf(cells[14]));
            matches.Add(new HistoricalMatch(
                cells[0],
                sport,
                DateTimeOffset.Parse(cells[2], CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind),
                features,
                OutcomeOf(cells[15])));
        }

        return matches;
    }

    public static Sport SportOf(string? value) =>
        string.Equals(value, "cricket", StringComparison.OrdinalIgnoreCase) ? Sport.Cricket : Sport.Chess;

    public static MatchOutcome OutcomeOf(string? value) => value?.ToLowerInvariant() switch
    {
        "side_a" => MatchOutcome.SideA,
        "draw" => MatchOutcome.Draw,
        _ => MatchOutcome.SideB,
    };

    private static SideState Side(JsonElement element) => new(
        element.GetProperty("id").GetString() ?? "",
        element.GetProperty("rating").GetDouble(),
        element.GetProperty("rd").GetDouble(),
        element.TryGetProperty("sigma", out var sigma) ? sigma.GetDouble() : 0.06,
        element.TryGetProperty("form", out var form) ? form.GetDouble() : 0.5);

    private static HomeAdvantage HomeOf(string? value) => value?.ToLowerInvariant() switch
    {
        "side_a" => HomeAdvantage.SideA,
        "side_b" => HomeAdvantage.SideB,
        _ => HomeAdvantage.Neutral,
    };

    private static PieceColour WhiteOf(string? value) => value?.ToLowerInvariant() switch
    {
        "side_a" => PieceColour.SideAWhite,
        "side_b" => PieceColour.SideBWhite,
        _ => PieceColour.NotApplicable,
    };

    private static double Double(string value) => double.Parse(value, CultureInfo.InvariantCulture);
}
