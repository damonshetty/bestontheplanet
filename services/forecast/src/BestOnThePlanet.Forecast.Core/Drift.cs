namespace BestOnThePlanet.Forecast.Core;

/// <summary>
/// Population stability index and rolling means.
/// The definitions match <c>src/lib/monitoring/metrics.ts</c>.
/// PSI below 0.10 is no significant shift. From 0.10 up to 0.25 is moderate and does not alert.
/// 0.25 or above alerts when the reference window has at least 30 rows and the recent
/// window meets its minimum. That minimum is 30 for cricket and 200 for chess.
/// Fewer recent rows is insufficient data and does not alert.
/// Numeric bins are deciles of the reference sample only, applied unchanged to the recent sample.
/// An empty bin is kept. A share below 0.0001 is raised to 0.0001 before the logarithm and is not renormalised.
/// Rolling Brier alerts when a complete window is strictly greater than the baseline plus 0.05.
/// The public monitor file is written by the site job from real forecasts. This class does not read the synthetic fixture.
/// </summary>
public static class Drift
{
    public const double PsiStableBelow = 0.1;
    public const double PsiAlertAt = 0.25;
    public const double PsiShareFloor = 0.0001;
    public const int PsiMinimumEachWindow = 30;

    /// <summary>Recent-window minimum for chess. Cricket keeps <see cref="PsiMinimumEachWindow"/>.</summary>
    public const int ChessRecentMinimum = 200;
    public const double BrierMargin = 0.05;

    public static string Band(double psi)
    {
        if (psi < PsiStableBelow) return "stable";
        if (psi < PsiAlertAt) return "moderate";
        return "shift";
    }

    public static double? PopulationStability(IReadOnlyList<int> reference, IReadOnlyList<int> recent)
    {
        if (reference.Count != recent.Count || reference.Count == 0) return null;
        double referenceTotal = 0;
        double recentTotal = 0;
        foreach (var count in reference) referenceTotal += count;
        foreach (var count in recent) recentTotal += count;
        if (referenceTotal <= 0 || recentTotal <= 0) return null;
        double psi = 0;
        for (var index = 0; index < reference.Count; index += 1)
        {
            var expected = Math.Max(reference[index] / referenceTotal, PsiShareFloor);
            var actual = Math.Max(recent[index] / recentTotal, PsiShareFloor);
            psi += (actual - expected) * Math.Log(actual / expected);
        }

        return psi;
    }

    /// <summary>Interior cuts of a sorted ascending sample. A repeated cut is dropped.</summary>
    public static IReadOnlyList<double> QuantileEdges(IReadOnlyList<double> sortedAscending, int bins)
    {
        if (bins < 2) throw new ArgumentOutOfRangeException(nameof(bins));
        var edges = new List<double>();
        for (var index = 1; index < bins; index += 1)
        {
            var at = Math.Min(sortedAscending.Count - 1, (int)Math.Floor(index * sortedAscending.Count / (double)bins));
            var value = sortedAscending[at];
            if (edges.Count == 0 || value > edges[^1]) edges.Add(value);
        }

        return edges;
    }

    public static int AssignBin(double value, IReadOnlyList<double> edges)
    {
        var index = 0;
        while (index < edges.Count && value >= edges[index]) index += 1;
        return index;
    }

    public static (int Counted, bool Complete, double? Mean) RollingMean(IReadOnlyList<double> oldestFirst, int window)
    {
        if (window < 1) throw new ArgumentOutOfRangeException(nameof(window));
        if (oldestFirst.Count == 0) return (0, false, null);
        var start = Math.Max(0, oldestFirst.Count - window);
        double sum = 0;
        var counted = 0;
        for (var index = start; index < oldestFirst.Count; index += 1)
        {
            sum += oldestFirst[index];
            counted += 1;
        }

        return (counted, oldestFirst.Count >= window, sum / counted);
    }

    public static bool PsiAlert(double? psi, int referenceCount, int recentCount, int minimumRecent = PsiMinimumEachWindow)
    {
        if (psi is null || !double.IsFinite(psi.Value)) return false;
        if (referenceCount < PsiMinimumEachWindow || recentCount < minimumRecent) return false;
        return psi.Value >= PsiAlertAt;
    }

    public static bool BrierAlert(double? rollingMean, bool complete, double? baseline, double margin = BrierMargin)
    {
        if (!complete || rollingMean is null || baseline is null) return false;
        if (!double.IsFinite(rollingMean.Value) || !double.IsFinite(baseline.Value)) return false;
        return rollingMean.Value > baseline.Value + margin;
    }
}
