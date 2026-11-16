namespace BestOnThePlanet.Forecast.Core;

public sealed record CalibrationBucket(
    string Label,
    double Lower,
    double Upper,
    int Count,
    double? MeanPredicted,
    double? Observed);

public sealed record AggregateMetrics(
    int Counted,
    double? Accuracy,
    double? Brier,
    double? LogLoss,
    IReadOnlyList<CalibrationBucket> Calibration);

public readonly record struct ScoredOutcomes(
    double Brier,
    double LogLoss,
    bool Correct,
    double ProbabilityOfActual,
    string FavouriteId,
    double FavouriteProbability,
    string Bucket);

/// <summary>
/// Multiclass Brier, natural-log loss and calibration bins.
/// The definitions match <c>src/lib/predictions/metrics.ts</c>.
/// Perfect Brier and log loss are 0. A two-way coin has Brier 0.5. A tie for the favourite is not a correct pick.
/// </summary>
public static class Scoring
{
    public const double Floor = 1e-15;

    public static double MulticlassBrier(IReadOnlyList<double> probabilities, int actualIndex)
    {
        double sum = 0;
        for (var index = 0; index < probabilities.Count; index += 1)
        {
            var outcome = index == actualIndex ? 1.0 : 0.0;
            var gap = probabilities[index] - outcome;
            sum += gap * gap;
        }

        return sum;
    }

    public static double LogLoss(IReadOnlyList<double> probabilities, int actualIndex)
    {
        var probability = actualIndex >= 0 && actualIndex < probabilities.Count ? probabilities[actualIndex] : 0;
        return -Math.Log(Math.Min(1, Math.Max(probability, Floor)));
    }

    public static double SoleAccuracy(IReadOnlyList<double> probabilities, int actualIndex)
    {
        if (probabilities.Count == 0)
        {
            return 0;
        }

        double best = double.NegativeInfinity;
        var leaders = 0;
        foreach (var probability in probabilities)
        {
            if (probability > best + 1e-12)
            {
                best = probability;
                leaders = 1;
            }
            else if (Math.Abs(probability - best) <= 1e-12)
            {
                leaders += 1;
            }
        }

        if (leaders != 1)
        {
            return 0;
        }

        var actual = actualIndex >= 0 && actualIndex < probabilities.Count ? probabilities[actualIndex] : -1;
        return Math.Abs(actual - best) <= 1e-12 ? 1 : 0;
    }

    public static (string Label, double Lower, double Upper) ProbabilityBucket(double probability)
    {
        var clamped = Math.Min(0.999999, Math.Max(0, probability));
        var lower = Math.Floor(clamped * 10) / 10;
        var upper = Math.Round((lower + 0.1) * 10) / 10;
        return ($"{lower:0.0}\u2013{upper:0.0}", lower, upper);
    }

    public static IReadOnlyList<CalibrationBucket> CalibrationBuckets(IReadOnlyList<(double Predicted, double Hit)> rows, int bins = 10)
    {
        var buckets = new CalibrationBucket[bins];
        var predicted = new double[bins];
        var hits = new double[bins];
        for (var index = 0; index < bins; index += 1)
        {
            var lower = (double)index / bins;
            var upper = (double)(index + 1) / bins;
            buckets[index] = new CalibrationBucket($"{lower:0.0}\u2013{upper:0.0}", lower, upper, 0, null, null);
        }

        foreach (var row in rows)
        {
            var index = Math.Min(bins - 1, Math.Max(0, (int)Math.Floor(row.Predicted * bins)));
            var current = buckets[index];
            buckets[index] = current with { Count = current.Count + 1 };
            predicted[index] += row.Predicted;
            hits[index] += row.Hit;
        }

        for (var index = 0; index < bins; index += 1)
        {
            if (buckets[index].Count == 0)
            {
                continue;
            }

            buckets[index] = buckets[index] with
            {
                MeanPredicted = predicted[index] / buckets[index].Count,
                Observed = hits[index] / buckets[index].Count,
            };
        }

        return buckets;
    }

    public static ScoredOutcomes? Score(OutcomeDistribution distribution, MatchOutcome actual)
    {
        var probabilities = distribution.ToArray();
        var actualIndex = distribution.IndexOf(actual);
        if (actualIndex < 0 || probabilities.Length == 0)
        {
            return null;
        }

        var favouriteIndex = 0;
        for (var index = 1; index < probabilities.Length; index += 1)
        {
            if (probabilities[index] > probabilities[favouriteIndex])
            {
                favouriteIndex = index;
            }
        }

        var bucket = ProbabilityBucket(probabilities[favouriteIndex]);
        return new ScoredOutcomes(
            MulticlassBrier(probabilities, actualIndex),
            LogLoss(probabilities, actualIndex),
            SoleAccuracy(probabilities, actualIndex) == 1,
            probabilities[actualIndex],
            distribution.Outcomes[favouriteIndex].Id,
            probabilities[favouriteIndex],
            bucket.Label);
    }

    public static AggregateMetrics Aggregate(IReadOnlyList<ForecastScore> scores)
    {
        if (scores.Count == 0)
        {
            return new AggregateMetrics(0, null, null, null, CalibrationBuckets(Array.Empty<(double Predicted, double Hit)>()));
        }

        double brier = 0;
        double loss = 0;
        double correct = 0;
        var rows = new List<(double Predicted, double Hit)>(scores.Count);
        foreach (var score in scores)
        {
            brier += score.Brier;
            loss += score.LogLoss;
            correct += score.Correct ? 1 : 0;
            var probabilities = score.Distribution.ToArray();
            var favourite = 0;
            for (var index = 1; index < probabilities.Length; index += 1)
            {
                if (probabilities[index] > probabilities[favourite])
                {
                    favourite = index;
                }
            }

            var actualIndex = score.Distribution.IndexOf(score.Actual);
            rows.Add((probabilities[favourite], favourite == actualIndex ? 1 : 0));
        }

        var counted = scores.Count;
        return new AggregateMetrics(
            counted,
            correct / counted,
            brier / counted,
            loss / counted,
            CalibrationBuckets(rows));
    }
}
