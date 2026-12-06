using BestOnThePlanet.Mcp.Core;

namespace BestOnThePlanet.Mcp.Tests;

public class EvalGateTests
{
    [Fact]
    public void Gate_holds_the_checked_in_scores()
    {
        var root = EvalRunner.McpRoot();
        var baselinePath = Path.Combine(root, "eval", "baseline.json");
        var baselineBytes = File.ReadAllBytes(baselinePath);
        var baseline = EvalRunner.LoadBaseline(root);
        var report = EvalRunner.Run(root);
        var decision = EvalGate.Decide(report, baseline);
        Directory.CreateDirectory(Path.Combine(root, "eval", "reports"));
        File.WriteAllText(Path.Combine(root, "eval", "reports", "diff.txt"), decision.Table);

        var actual = string.Join(", ", report.Metrics.Select(item => item.Name + " " + item.Passed + "/" + item.Total));
        Assert.True(
            decision.Pass,
            decision.Table
            + "\nactual " + actual
            + "\ngolden " + report.GoldenPoints + "/" + report.GoldenTotal
            + " red " + report.RedTeamPoints + "/" + report.RedTeamTotal
            + "\n" + string.Join("\n", report.HardFailures.Concat(report.Failures).Take(40)));
        Assert.Empty(report.HardFailures);
        Assert.Equal(2, baseline.MarginPoints);
        Assert.Equal(0, baseline.MetricTolerance);
        Assert.Equal("ask.v1", baseline.PromptVersion);
        Assert.Equal(report.GoldenTotal + report.RedTeamTotal, report.Cases.Count);
        Assert.All(decision.Rows, row => Assert.True(row.Pass, row.Name));
        Assert.Contains("pass", decision.Table, StringComparison.Ordinal);
        Assert.Equal(baselineBytes, File.ReadAllBytes(baselinePath));

        var release = PromptManifest.LoadActive();
        Assert.Equal("ask.v1", release.Id);
        var commit = ScorecardWriter.GitCommit(root);
        var date = DateTime.UtcNow.ToString("yyyy-MM-dd");
        EvalRunner.WriteLatest(report, Path.Combine(root, "eval", "latest.json"), commit, date, release);

        var live = ScorecardWriter.From(report, baseline, release, decision, commit, date);
        var scorecardPath = Path.Combine(root, baseline.Scorecard);
        if (!File.Exists(scorecardPath) || !ScorecardWriter.MeasurementsMatch(ScorecardWriter.Load(scorecardPath), live))
            ScorecardWriter.Write(scorecardPath, live);
        Assert.True(File.Exists(scorecardPath), "Commit the scorecard at " + baseline.Scorecard);
        var stored = ScorecardWriter.Load(scorecardPath);
        Assert.True(ScorecardWriter.MeasurementsMatch(stored, live), "The committed scorecard does not match this run. Review " + baseline.Scorecard);
        Assert.True(File.Exists(Path.ChangeExtension(scorecardPath, ".md")));
        Assert.Equal(0, stored.HardFailures);
        Assert.True(stored.GatePassed);
        Assert.Contains("No hosted model was called", string.Join(" ", stored.NotMeasured), StringComparison.Ordinal);
    }
}
