using BestOnThePlanet.Forecast.Core;

namespace BestOnThePlanet.Forecast.Tests;

public sealed class DriftTests
{
    [Fact]
    public void Psi_is_zero_when_the_shares_match()
    {
        Assert.Equal(0, Drift.PopulationStability([40, 60], [80, 120]));
    }

    [Fact]
    public void Psi_matches_the_hand_expansion_for_a_swapped_90_10()
    {
        // (0.1 - 0.9) * ln(0.1 / 0.9) + (0.9 - 0.1) * ln(0.9 / 0.1) = 1.6 * ln(9)
        var psi = Drift.PopulationStability([90, 10], [10, 90]);
        Assert.Equal(1.6 * Math.Log(9), psi!.Value, precision: 12);
        Assert.Equal("shift", Drift.Band(psi.Value));
    }

    [Fact]
    public void Psi_floors_an_empty_bin()
    {
        const double floor = Drift.PsiShareFloor;
        var expected = (floor - 1) * Math.Log(floor) + (1 - floor) * Math.Log(1 / floor);
        Assert.Equal(expected, Drift.PopulationStability([100, 0], [0, 100])!.Value, precision: 12);
    }

    [Fact]
    public void Quantile_edges_match_the_worked_sample()
    {
        var edges = Drift.QuantileEdges([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5);
        Assert.Equal([3, 5, 7, 9], edges);
        Assert.Equal(0, Drift.AssignBin(1, edges));
        Assert.Equal(1, Drift.AssignBin(3, edges));
        Assert.Equal(4, Drift.AssignBin(9, edges));
        Assert.Equal(4, Drift.AssignBin(10, edges));
        Assert.Equal(new[] { 5d }, Drift.QuantileEdges([5, 5, 5, 5], 4));
    }

    [Fact]
    public void Bands_use_0_10_and_0_25_and_a_short_window_does_not_alert()
    {
        Assert.Equal("stable", Drift.Band(0.099));
        Assert.Equal("moderate", Drift.Band(0.1));
        Assert.Equal("moderate", Drift.Band(0.249));
        Assert.Equal("shift", Drift.Band(0.25));
        Assert.True(Drift.PsiAlert(0.25, 30, 30));
        Assert.False(Drift.PsiAlert(0.249, 100, 100));
        Assert.False(Drift.PsiAlert(4, 1000, 29));
        Assert.Equal(200, Drift.ChessRecentMinimum);
        Assert.False(Drift.PsiAlert(4, 1643, 199, Drift.ChessRecentMinimum));
        Assert.False(Drift.PsiAlert(4, 1643, 50, Drift.ChessRecentMinimum));
        Assert.True(Drift.PsiAlert(0.25, 1643, 200, Drift.ChessRecentMinimum));
        Assert.False(Drift.PsiAlert(0.249, 1643, 200, Drift.ChessRecentMinimum));
    }

    [Fact]
    public void Rolling_mean_uses_the_tail_and_a_short_window_is_incomplete()
    {
        var pair = Drift.RollingMean([0.2, 0.4, 0.6], 2);
        Assert.Equal(2, pair.Counted);
        Assert.True(pair.Complete);
        Assert.Equal(0.5, pair.Mean);
        var shortWindow = Drift.RollingMean([0.2, 0.4, 0.6], 30);
        Assert.Equal(3, shortWindow.Counted);
        Assert.False(shortWindow.Complete);
        Assert.Equal(0.4, shortWindow.Mean!.Value, precision: 12);
        Assert.Null(Drift.RollingMean([], 90).Mean);
    }

    [Fact]
    public void Brier_alert_needs_a_complete_window_strictly_above_the_margin()
    {
        Assert.Equal(0.05, Drift.BrierMargin);
        Assert.True(Drift.BrierAlert(0.52, true, 0.46));
        Assert.False(Drift.BrierAlert(0.51, true, 0.46));
        Assert.False(Drift.BrierAlert(0.9, false, 0.46));
        Assert.False(Drift.BrierAlert(0.9, true, null));
    }
}
