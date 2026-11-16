using System.Text.Json;

namespace BestOnThePlanet.Forecast.Core;

/// <summary>
/// Fictional players and results. The outcome is sampled from the pre-match features plus a fixed seed.
/// Form on a row is the value before that match. Nothing here is a Lichess or Cricsheet row.
/// </summary>
public static class SyntheticHistory
{
    public const string Publication = "synthetic-fixture";

    public static IReadOnlyList<HistoricalMatch> Create(int perSport = 96, int seed = 20261116)
    {
        var random = new Random(seed);
        var matches = new List<HistoricalMatch>(perSport * 2);
        matches.AddRange(SportSeries(Sport.Chess, perSport, random, new DateTimeOffset(2023, 1, 2, 15, 0, 0, TimeSpan.Zero)));
        matches.AddRange(SportSeries(Sport.Cricket, perSport, random, new DateTimeOffset(2023, 1, 3, 9, 0, 0, TimeSpan.Zero)));
        return matches;
    }

    public static IReadOnlyList<RatedPlayer> RatingBook(IReadOnlyList<HistoricalMatch>? matches = null)
    {
        matches ??= Create();
        return matches
            .SelectMany(match => new[]
            {
                new RatedPlayer(match.Sport, match.Features.SideA),
                new RatedPlayer(match.Sport, match.Features.SideB),
            })
            .GroupBy(player => (player.Sport, player.State.Id))
            .Select(group => group.First())
            .OrderBy(player => player.Sport)
            .ThenBy(player => player.State.Id, StringComparer.Ordinal)
            .ToList();
    }

    public static async Task WriteFixturesAsync(string directory, CancellationToken cancellationToken)
    {
        Directory.CreateDirectory(directory);
        var matches = Create();
        var history = new
        {
            publication = Publication,
            publicSite = false,
            note = "Fictional players and results for the local forecast prototype. Not a Lichess or Cricsheet dump.",
            matches = matches.Select(HistoryFile.ToDto),
        };
        var ratings = new
        {
            publication = Publication,
            publicSite = false,
            note = "A small lookup of the same fictional players, for forecast requests that pass ids instead of ratings.",
            ratings = RatingBook(matches).Select(player => new
            {
                id = player.State.Id,
                sport = player.Sport.ToString().ToLowerInvariant(),
                rating = player.State.Rating,
                rd = player.State.Rd,
                sigma = player.State.Sigma,
                form = player.State.Form,
            }),
        };
        var json = new JsonSerializerOptions { WriteIndented = true };
        await File.WriteAllTextAsync(Path.Combine(directory, "history.json"), JsonSerializer.Serialize(history, json), cancellationToken);
        await File.WriteAllTextAsync(Path.Combine(directory, "ratings.json"), JsonSerializer.Serialize(ratings, json), cancellationToken);
        await File.WriteAllTextAsync(Path.Combine(directory, "cricket-sample.csv"), CsvHistory.Write(matches.Where(match => match.Sport == Sport.Cricket).Take(8)), cancellationToken);
        var quotes = Quotes(matches);
        await File.WriteAllTextAsync(
            Path.Combine(directory, "odds.json"),
            JsonSerializer.Serialize(new
            {
                publication = Publication,
                publicSite = false,
                note = "Fictional decimal odds. Not taken from a bookmaker. Chess rows exist only so the shape can be tested; the benchmark is for cricket.",
                rows = quotes.Select(OddsFile.ToDto),
            }, json),
            cancellationToken);
        await File.WriteAllTextAsync(Path.Combine(directory, "odds-sample.csv"), OddsFile.WriteCsv(quotes.Where(quote => quote.Sport == Sport.Cricket).Take(4)), cancellationToken);
    }

    /// <summary>Prices from the pre-match expected score plus a 6% margin. The result is not used.</summary>
    public static IReadOnlyList<MarketQuote> Quotes(IReadOnlyList<HistoricalMatch> matches, double margin = 0.06)
    {
        return matches.Select(match =>
        {
            var fair = BaselinePredictor.Predict(match.Features);
            var prices = fair.Outcomes
                .Select(outcome => new QuotedPrice(outcome.Id, 1.0 / (outcome.Probability * (1 + margin))))
                .ToList();
            return new MarketQuote(
                match.MatchId,
                match.Sport,
                "fixture-book",
                "synthetic-fixture",
                match.StartsAt.AddHours(-6),
                match.StartsAt,
                OddsRemoval.Proportional,
                prices);
        }).ToList();
    }

    private static IEnumerable<HistoricalMatch> SportSeries(Sport sport, int count, Random random, DateTimeOffset start)
    {
        var players = Players(sport);
        var forms = players.ToDictionary(player => player.Id, _ => 0.5, StringComparer.Ordinal);
        for (var index = 0; index < count; index += 1)
        {
            var sideA = players[index % players.Count];
            var sideB = players[(index * 3 + 1) % players.Count];
            if (sideA.Id == sideB.Id)
            {
                sideB = players[(index + 1) % players.Count];
            }

            var home = sport == Sport.Cricket
                ? index % 5 == 0 ? HomeAdvantage.Neutral : index % 2 == 0 ? HomeAdvantage.SideA : HomeAdvantage.SideB
                : HomeAdvantage.Neutral;
            var colour = sport == Sport.Chess
                ? index % 2 == 0 ? PieceColour.SideAWhite : PieceColour.SideBWhite
                : PieceColour.NotApplicable;
            var features = new MatchFeatures(
                sport,
                sideA with { Form = forms[sideA.Id] },
                sideB with { Form = forms[sideB.Id] },
                home,
                colour);
            var expected = ShiftedExpectation(features);
            var outcome = Sample(sport, index, features, expected, random);
            yield return new HistoricalMatch(
                $"{sport.ToString().ToLowerInvariant()}-{index + 1:000}",
                sport,
                start.AddDays(index),
                features,
                outcome);

            forms[sideA.Id] = NextForm(forms[sideA.Id], outcome, forSideA: true);
            forms[sideB.Id] = NextForm(forms[sideB.Id], outcome, forSideA: false);
        }
    }

    private static double ShiftedExpectation(MatchFeatures features)
    {
        var expected = Glicko2.ExpectedScore(features.SideA.Rating, features.SideA.Rd, features.SideB.Rating, features.SideB.Rd);
        var form = 0.12 * (features.SideA.Form - features.SideB.Form);
        var home = features.Home switch
        {
            HomeAdvantage.SideA => 0.06,
            HomeAdvantage.SideB => -0.06,
            _ => 0,
        };
        var white = features.Colour switch
        {
            PieceColour.SideAWhite => 0.03,
            PieceColour.SideBWhite => -0.03,
            _ => 0,
        };
        return Math.Clamp(expected + form + home + white, 0.05, 0.95);
    }

    private static MatchOutcome Sample(Sport sport, int index, MatchFeatures features, double expectedA, Random random)
    {
        if (sport == Sport.Chess && index < 48 && index % 7 == 3 && Math.Abs(features.SideA.Rating - features.SideB.Rating) < 180)
        {
            return MatchOutcome.Draw;
        }

        if (sport == Sport.Cricket)
        {
            return random.NextDouble() < expectedA ? MatchOutcome.SideA : MatchOutcome.SideB;
        }

        var distribution = BaselinePredictor.FromExpectedScore(Sport.Chess, expectedA);
        var roll = random.NextDouble();
        var sideA = distribution.ProbabilityOf("side_a");
        var draw = distribution.ProbabilityOf("draw");
        if (roll < sideA)
        {
            return MatchOutcome.SideA;
        }

        if (roll < sideA + draw)
        {
            return MatchOutcome.Draw;
        }

        return MatchOutcome.SideB;
    }

    private static double NextForm(double form, MatchOutcome outcome, bool forSideA)
    {
        var score = outcome switch
        {
            MatchOutcome.Draw => 0.5,
            MatchOutcome.SideA => forSideA ? 1 : 0,
            MatchOutcome.SideB => forSideA ? 0 : 1,
            _ => 0.5,
        };
        return ((form * 5) + score) / 6;
    }

    private static IReadOnlyList<SideState> Players(Sport sport)
    {
        var prefix = sport == Sport.Chess ? "chess" : "cricket";
        var ratings = new[] { 1680d, 1620d, 1575d, 1530d, 1490d, 1440d, 1710d, 1395d };
        var deviations = new[] { 55d, 70d, 48d, 90d, 64d, 110d, 42d, 130d };
        return ratings.Select((rating, index) => new SideState(
            $"{prefix}-p{index + 1:00}",
            rating,
            deviations[index],
            0.06,
            0.5)).ToList();
    }
}

public static class HistoryFile
{
    public static object ToDto(HistoricalMatch match) => new
    {
        matchId = match.MatchId,
        sport = match.Sport.ToString().ToLowerInvariant(),
        startsAt = match.StartsAt,
        sideA = Side(match.Features.SideA),
        sideB = Side(match.Features.SideB),
        home = match.Features.Home switch
        {
            HomeAdvantage.SideA => "side_a",
            HomeAdvantage.SideB => "side_b",
            _ => "neutral",
        },
        white = match.Features.Colour switch
        {
            PieceColour.SideAWhite => "side_a",
            PieceColour.SideBWhite => "side_b",
            _ => "not_applicable",
        },
        outcome = match.Outcome switch
        {
            MatchOutcome.SideA => "side_a",
            MatchOutcome.Draw => "draw",
            _ => "side_b",
        },
    };

    private static object Side(SideState side) => new
    {
        id = side.Id,
        rating = side.Rating,
        rd = side.Rd,
        sigma = side.Sigma,
        form = side.Form,
    };
}

public static class CsvHistory
{
    public const string Header = "matchId,sport,startsAt,sideAId,ratingA,rdA,sigmaA,formA,sideBId,ratingB,rdB,sigmaB,formB,home,white,outcome";

    public static string Write(IEnumerable<HistoricalMatch> matches)
    {
        var builder = new System.Text.StringBuilder();
        builder.AppendLine(Header);
        foreach (var match in matches)
        {
            builder.AppendLine(string.Join(',',
                match.MatchId,
                match.Sport.ToString().ToLowerInvariant(),
                match.StartsAt.ToString("O"),
                match.Features.SideA.Id,
                match.Features.SideA.Rating.ToString("0.####"),
                match.Features.SideA.Rd.ToString("0.####"),
                match.Features.SideA.Sigma.ToString("0.####"),
                match.Features.SideA.Form.ToString("0.####"),
                match.Features.SideB.Id,
                match.Features.SideB.Rating.ToString("0.####"),
                match.Features.SideB.Rd.ToString("0.####"),
                match.Features.SideB.Sigma.ToString("0.####"),
                match.Features.SideB.Form.ToString("0.####"),
                Home(match.Features.Home),
                White(match.Features.Colour),
                Outcome(match.Outcome)));
        }

        return builder.ToString();
    }

    private static string Home(HomeAdvantage home) => home switch
    {
        HomeAdvantage.SideA => "side_a",
        HomeAdvantage.SideB => "side_b",
        _ => "neutral",
    };

    private static string White(PieceColour colour) => colour switch
    {
        PieceColour.SideAWhite => "side_a",
        PieceColour.SideBWhite => "side_b",
        _ => "not_applicable",
    };

    private static string Outcome(MatchOutcome outcome) => outcome switch
    {
        MatchOutcome.SideA => "side_a",
        MatchOutcome.Draw => "draw",
        _ => "side_b",
    };

}
