using BestOnThePlanet.Forecast.Core;
using BestOnThePlanet.Forecast.Infrastructure;

namespace BestOnThePlanet.Forecast.Tests;

public sealed class BacktestAndModelTests
{
    [Fact]
    public void Ml_model_probabilities_sum_to_one_and_follow_a_separable_signal()
    {
        var rows = new List<HistoricalMatch>();
        for (var index = 0; index < 40; index += 1)
        {
            var sideAWins = index % 2 == 0;
            rows.Add(new HistoricalMatch(
                $"sep-{index}",
                Sport.Cricket,
                DateTimeOffset.UnixEpoch.AddDays(index),
                new MatchFeatures(
                    Sport.Cricket,
                    new SideState("a", sideAWins ? 1800 : 1300, 40, 0.06, sideAWins ? 0.8 : 0.2),
                    new SideState("b", sideAWins ? 1300 : 1800, 40, 0.06, sideAWins ? 0.2 : 0.8),
                    HomeAdvantage.Neutral,
                    PieceColour.NotApplicable),
                sideAWins ? MatchOutcome.SideA : MatchOutcome.SideB));
        }

        var model = new MlNetTrainer().Train(Sport.Cricket, rows);
        var favourite = model.Predict(rows[0].Features);
        var underdog = model.Predict(rows[1].Features);
        Assert.Equal(1, favourite.ToArray().Sum(), precision: 5);
        Assert.Equal(1, underdog.ToArray().Sum(), precision: 5);
        Assert.True(favourite.ProbabilityOf("side_a") > favourite.ProbabilityOf("side_b"));
        Assert.True(underdog.ProbabilityOf("side_b") > underdog.ProbabilityOf("side_a"));
    }

    [Fact]
    public void Backtest_folds_do_not_leak_and_compare_both_models()
    {
        var matches = SyntheticHistory.Create();
        var report = new BacktestRunner(new MlNetTrainer(), new FixedClock(new DateTimeOffset(2026, 11, 16, 0, 0, 0, TimeSpan.Zero)))
            .Run(matches, BacktestOptions.Default, "synthetic");
        Assert.NotEmpty(report.Folds);
        foreach (var fold in report.Folds)
        {
            Assert.True(fold.TrainMaxStartsAt < fold.TestMinStartsAt);
            Assert.Empty(fold.TrainMatchIds.Intersect(fold.TestMatchIds, StringComparer.Ordinal));
            Assert.Null(fold.MlSkippedReason);
        }

        Assert.Contains(report.Sports, sport => sport.Sport == Sport.Chess && sport.Model == "baseline-glicko2");
        Assert.Contains(report.Sports, sport => sport.Sport == Sport.Cricket && sport.Model == "mlnet-sdca");
        Assert.All(report.Sports, sport => Assert.True(sport.Metrics.Counted > 0));
        Assert.All(report.Sports, sport => Assert.InRange(sport.Metrics.Brier!.Value, 0, 2));
        var markdown = BacktestReportWriter.ToMarkdown(report);
        Assert.Contains("baseline-glicko2", markdown, StringComparison.Ordinal);
        Assert.Contains("not a public tip", markdown, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Report_writer_emits_markdown_and_json()
    {
        var directory = Path.Combine(Path.GetTempPath(), "forecast-report-" + Guid.NewGuid().ToString("n"));
        var matches = SyntheticHistory.Create(perSport: 64);
        var report = new BacktestRunner(new MlNetTrainer(), new FixedClock(DateTimeOffset.UnixEpoch))
            .Run(matches, new BacktestOptions(32, 16, 8), "synthetic");
        await BacktestReportWriter.WriteAsync(report, directory, CancellationToken.None);
        Assert.True(File.Exists(Path.Combine(directory, "backtest.md")));
        var json = await File.ReadAllTextAsync(Path.Combine(directory, "backtest.json"));
        Assert.Contains("\"model\": \"baseline-glicko2\"", json, StringComparison.Ordinal);
        Assert.Contains("\"model\": \"mlnet-sdca\"", json, StringComparison.Ordinal);
    }
}
