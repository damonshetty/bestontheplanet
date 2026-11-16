namespace BestOnThePlanet.Forecast.Core;

public enum OddsRemoval
{
    Proportional,
    Shin,
}

public sealed record QuotedPrice(string OutcomeId, double DecimalOdds);

public sealed record MarketQuote(
    string MatchId,
    Sport Sport,
    string Bookmaker,
    string Source,
    DateTimeOffset CapturedAt,
    DateTimeOffset StartsAt,
    OddsRemoval Method,
    IReadOnlyList<QuotedPrice> Prices);

/// <summary>Bookmaker prices locked before the start. Decimal odds and the devigged probabilities do not change.</summary>
public sealed record LockedOdds(
    Guid Id,
    string MatchId,
    Sport Sport,
    string Bookmaker,
    string Source,
    DateTimeOffset CapturedAt,
    DateTimeOffset StartsAt,
    DateTimeOffset LockedAt,
    OddsRemoval Method,
    IReadOnlyList<QuotedPrice> Prices,
    OutcomeDistribution Implied,
    double Overround);

public sealed record MarketScore(
    Guid Id,
    Guid OddsId,
    string MatchId,
    Sport Sport,
    string Bookmaker,
    DateTimeOffset StartsAt,
    OutcomeDistribution Distribution,
    MatchOutcome Actual,
    double Brier,
    double LogLoss,
    bool Correct,
    DateTimeOffset ScoredAt);

public sealed record OddsLockResult(LockedOdds Odds, bool AlreadyLocked);

public sealed record OddsImportResult(int Locked, int AlreadyLocked, IReadOnlyList<string> Rejected);

public readonly record struct MeanInterval(double Mean, double Low, double High);

public sealed record RollingPoint(
    string Through,
    int Count,
    double ModelBrier,
    double MarketBrier,
    double BrierDifference,
    double LogLossDifference);

public sealed record MarketComparison(
    Sport Sport,
    string ModelName,
    string Bookmaker,
    int SampleSize,
    double ModelBrier,
    double MarketBrier,
    MeanInterval BrierDifference,
    double ModelLogLoss,
    double MarketLogLoss,
    MeanInterval LogLossDifference,
    AggregateMetrics ModelCalibration,
    AggregateMetrics MarketCalibration,
    IReadOnlyList<RollingPoint> Rolling,
    string Note);

/// <summary>
/// Turns decimal odds into probabilities. Proportional normalisation divides each raw price by the sum.
/// Shin's method is optional. It solves for an insider share so the adjusted prices sum to 1
/// (Strumbelj's form of Shin, using the sum of the raw prices in the square root).
/// </summary>
public static class OddsMath
{
    public static (OutcomeDistribution Implied, double Overround, double? InsiderShare) Devig(
        Sport sport,
        IReadOnlyList<QuotedPrice> prices,
        OddsRemoval method)
    {
        var labels = OutcomeDistribution.Labels(sport);
        if (prices.Count != labels.Count)
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, $"{sport} odds need {string.Join(", ", labels)}.");
        }

        var raw = new double[labels.Count];
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var price in prices)
        {
            var index = labels.ToList().FindIndex(label => label == price.OutcomeId);
            if (index < 0 || !seen.Add(price.OutcomeId))
            {
                throw new ForecastRejectedException(
                    ForecastRejection.Invalid,
                    $"Odds for {sport} must quote each of {string.Join(", ", labels)} once.");
            }

            if (!double.IsFinite(price.DecimalOdds) || price.DecimalOdds <= 1)
            {
                throw new ForecastRejectedException(ForecastRejection.Invalid, $"Decimal odds for {price.OutcomeId} must be greater than 1.");
            }

            raw[index] = 1.0 / price.DecimalOdds;
        }

        var sum = raw.Sum();
        var overround = sum - 1;
        if (method == OddsRemoval.Proportional || Math.Abs(overround) < 1e-12)
        {
            var fair = raw.Select(value => value / sum).ToArray();
            return (Distribution(sport, labels, fair), overround, method == OddsRemoval.Shin ? 0 : null);
        }

        var (adjusted, insider) = Shin(raw);
        return (Distribution(sport, labels, adjusted), overround, insider);
    }

    private static (double[] Probabilities, double InsiderShare) Shin(double[] raw)
    {
        var total = raw.Sum();
        double SumAt(double z)
        {
            double sum = 0;
            foreach (var price in raw)
            {
                sum += Adjusted(price, z, total);
            }

            return sum;
        }

        var lo = 1e-12;
        var hi = 0.25;
        var flo = SumAt(lo) - 1;
        var fhi = SumAt(hi) - 1;
        var guard = 0;
        while (flo * fhi > 0 && hi < 0.95 && guard < 20)
        {
            hi = Math.Min(0.95, hi + 0.1);
            fhi = SumAt(hi) - 1;
            guard += 1;
        }

        if (flo * fhi > 0)
        {
            return (raw.Select(price => price / total).ToArray(), 0);
        }

        for (var step = 0; step < 80; step += 1)
        {
            var mid = (lo + hi) / 2;
            var value = SumAt(mid) - 1;
            if (Math.Abs(value) < 1e-12)
            {
                lo = hi = mid;
                break;
            }

            if (flo * value <= 0)
            {
                hi = mid;
                fhi = value;
            }
            else
            {
                lo = mid;
                flo = value;
            }
        }

        var insider = (lo + hi) / 2;
        return (raw.Select(price => Adjusted(price, insider, total)).ToArray(), insider);
    }

    public static MeanInterval MeanDifference(IReadOnlyList<double> model, IReadOnlyList<double> market, int replicates, int seed)
    {
        if (model.Count != market.Count || model.Count == 0)
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, "A market comparison needs paired scores.");
        }

        if (replicates < 100)
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, "The bootstrap needs at least 100 replicates.");
        }

        var difference = new double[model.Count];
        for (var index = 0; index < difference.Length; index += 1)
        {
            difference[index] = model[index] - market[index];
        }

        var mean = difference.Average();
        var random = new Random(seed);
        var samples = new double[replicates];
        for (var replicate = 0; replicate < replicates; replicate += 1)
        {
            double total = 0;
            for (var draw = 0; draw < difference.Length; draw += 1)
            {
                total += difference[random.Next(difference.Length)];
            }

            samples[replicate] = total / difference.Length;
        }

        Array.Sort(samples);
        var lowIndex = (int)Math.Floor(0.025 * (replicates - 1));
        var highIndex = (int)Math.Ceiling(0.975 * (replicates - 1));
        return new MeanInterval(mean, samples[lowIndex], samples[highIndex]);
    }

    public static IReadOnlyList<MarketComparison> Compare(
        IReadOnlyList<ForecastScore> models,
        IReadOnlyList<MarketScore> markets,
        int replicates = 2000,
        int seed = 20261116)
    {
        var comparisons = new List<MarketComparison>();
        foreach (var sport in new[] { Sport.Chess, Sport.Cricket })
        {
            var sportMarkets = markets.Where(row => row.Sport == sport).ToList();
            var sportModels = models.Where(row => row.Sport == sport).ToList();
            foreach (var book in sportMarkets.Select(row => row.Bookmaker).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal))
            {
                var bookRows = sportMarkets.Where(row => row.Bookmaker == book).ToList();
                foreach (var name in sportModels.Select(row => row.ModelName).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal))
                {
                    var pairs = Pair(sportModels.Where(row => row.ModelName == name).ToList(), bookRows);
                    if (pairs.Count == 0)
                    {
                        continue;
                    }

                    comparisons.Add(Build(sport, name, book, pairs, replicates, seed));
                }
            }
        }

        return comparisons;
    }

    private static MarketComparison Build(
        Sport sport,
        string modelName,
        string bookmaker,
        IReadOnlyList<(ForecastScore Model, MarketScore Market)> pairs,
        int replicates,
        int seed)
    {
        var ordered = pairs.OrderBy(pair => pair.Market.StartsAt).ThenBy(pair => pair.Model.MatchId, StringComparer.Ordinal).ToList();
        var brier = MeanDifference(ordered.Select(pair => pair.Model.Brier).ToList(), ordered.Select(pair => pair.Market.Brier).ToList(), replicates, seed);
        var logLoss = MeanDifference(ordered.Select(pair => pair.Model.LogLoss).ToList(), ordered.Select(pair => pair.Market.LogLoss).ToList(), replicates, seed);
        var rolling = new List<RollingPoint>();
        var months = ordered.GroupBy(pair => pair.Market.StartsAt.ToString("yyyy-MM")).OrderBy(group => group.Key, StringComparer.Ordinal).ToList();
        var cumulative = new List<(ForecastScore Model, MarketScore Market)>();
        foreach (var month in months)
        {
            cumulative.AddRange(month);
            rolling.Add(new RollingPoint(
                month.Key,
                cumulative.Count,
                cumulative.Average(pair => pair.Model.Brier),
                cumulative.Average(pair => pair.Market.Brier),
                cumulative.Average(pair => pair.Model.Brier - pair.Market.Brier),
                cumulative.Average(pair => pair.Model.LogLoss - pair.Market.LogLoss)));
        }

        return new MarketComparison(
            sport,
            modelName,
            bookmaker,
            ordered.Count,
            ordered.Average(pair => pair.Model.Brier),
            ordered.Average(pair => pair.Market.Brier),
            brier,
            ordered.Average(pair => pair.Model.LogLoss),
            ordered.Average(pair => pair.Market.LogLoss),
            logLoss,
            Scoring.Aggregate(ordered.Select(pair => pair.Model).ToList()),
            Scoring.Aggregate(ordered.Select(pair => ToForecastScore(pair.Market)).ToList()),
            rolling,
            Note(sport, ordered.Count, brier, logLoss));
    }

    private static string Note(Sport sport, int count, MeanInterval brier, MeanInterval logLoss)
    {
        var sportLine = sport == Sport.Chess
            ? "Chess has almost no bookmaker markets, so a chess row here is only a shape check."
            : "This benchmark is meant for cricket, where a book sometimes posts a price.";
        var separates = (brier.High < 0 && logLoss.High < 0) || (brier.Low > 0 && logLoss.Low > 0);
        var sample = separates
            ? $"The bootstrap interval on this sample of {count} does not cover zero."
            : $"The bootstrap interval on this sample of {count} covers zero or the two scores disagree.";
        return $"Beating the market is hard. A small sample proves nothing. {sample} Difference is model minus market, so a negative number means the model score is lower, which is better. {sportLine}";
    }

    private static List<(ForecastScore Model, MarketScore Market)> Pair(IReadOnlyList<ForecastScore> models, IReadOnlyList<MarketScore> markets)
    {
        var byMatch = markets.GroupBy(row => row.MatchId, StringComparer.Ordinal).ToDictionary(group => group.Key, group => group.First(), StringComparer.Ordinal);
        var pairs = new List<(ForecastScore Model, MarketScore Market)>();
        foreach (var model in models)
        {
            if (byMatch.TryGetValue(model.MatchId, out var market))
            {
                pairs.Add((model, market));
            }
        }

        return pairs;
    }

    private static ForecastScore ToForecastScore(MarketScore market) => new(
        market.Id,
        market.OddsId,
        market.MatchId,
        market.Sport,
        Guid.Empty,
        market.Bookmaker,
        market.Distribution,
        market.Actual,
        market.Brier,
        market.LogLoss,
        market.Correct,
        market.ScoredAt);

    private static double Adjusted(double raw, double z, double total)
    {
        if (z <= 1e-15)
        {
            return raw / Math.Sqrt(total);
        }

        return (Math.Sqrt((z * z) + (4 * (1 - z) * raw * raw / total)) - z) / (2 * (1 - z));
    }

    private static OutcomeDistribution Distribution(Sport sport, IReadOnlyList<string> labels, IReadOnlyList<double> probabilities)
    {
        var map = new Dictionary<string, double>(StringComparer.Ordinal);
        for (var index = 0; index < labels.Count; index += 1)
        {
            map[labels[index]] = probabilities[index];
        }

        return OutcomeDistribution.FromLabelMap(sport, map);
    }
}

public static class LockRulesOdds
{
    public static void EnsureBeforeStart(DateTimeOffset now, DateTimeOffset capturedAt, DateTimeOffset startsAt)
    {
        if (now >= startsAt)
        {
            throw new ForecastRejectedException(ForecastRejection.AfterStart, "Odds cannot be locked at or after the match start.");
        }

        if (capturedAt >= startsAt)
        {
            throw new ForecastRejectedException(ForecastRejection.AfterStart, "Odds captured at or after the start are late and are not stored.");
        }
    }
}
