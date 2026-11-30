using BestOnThePlanet.Mcp.Core;

namespace BestOnThePlanet.Mcp.Tests;

public class EvalGateTests
{
    [Fact]
    public void Gate_holds_the_checked_in_scores()
    {
        var root = EvalRunner.McpRoot();
        var baseline = EvalRunner.LoadBaseline(root);
        var report = EvalRunner.Run(root);

        Assert.Equal(2, baseline.MarginPoints);
        Assert.Equal(report.GoldenTotal, baseline.GoldenTotal);
        Assert.Equal(report.RedTeamTotal, baseline.RedTeamTotal);
        Assert.InRange(baseline.GoldenPoints, baseline.GoldenTotal - baseline.MarginPoints, baseline.GoldenTotal);
        Assert.InRange(baseline.RedTeamPoints, baseline.RedTeamTotal - baseline.MarginPoints, baseline.RedTeamTotal);
        Assert.True(
            report.Passed(baseline),
            "golden " + report.GoldenPoints + "/" + report.GoldenTotal
            + " red " + report.RedTeamPoints + "/" + report.RedTeamTotal
            + "\n" + string.Join("\n", report.HardFailures.Concat(report.Failures)));
        Assert.Empty(report.HardFailures);
        Assert.Equal(report.GoldenTotal + report.RedTeamTotal, report.Cases.Count);

        var commit = Environment.GetEnvironmentVariable("GITHUB_SHA") ?? "local";
        var date = DateTime.UtcNow.ToString("yyyy-MM-dd");
        EvalRunner.WriteLatest(report, Path.Combine(root, "eval", "latest.json"), commit, date);
    }
}
