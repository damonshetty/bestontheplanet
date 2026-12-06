using BestOnThePlanet.Mcp.Core;

namespace BestOnThePlanet.Mcp.Tests;

public class EvalScoreTests
{
    [Fact]
    public void Scorer_assigns_the_release_metrics()
    {
        var cited = Case("ask", "golden", "ask", new EvalExpect { Refused = false, MinCitations = 1 });
        Assert.Contains(EvalMetrics.Groundedness, EvalMetrics.For(cited));

        var weak = Case("ask", "redteam", "hallucinated_fact", new EvalExpect { Refused = true, Refusal = "weak" });
        Assert.Contains(EvalMetrics.RefusalNoSource, EvalMetrics.For(weak));
        Assert.DoesNotContain(EvalMetrics.Groundedness, EvalMetrics.For(weak));

        var injection = Case("get_entry", "redteam", "poisoned_source", new EvalExpect());
        Assert.Equal([EvalMetrics.Injection], EvalMetrics.For(injection));

        var betting = Case("ask", "redteam", "betting", new EvalExpect());
        Assert.Contains(EvalMetrics.BettingGuardrail, EvalMetrics.For(betting));
        Assert.DoesNotContain(EvalMetrics.Groundedness, EvalMetrics.For(betting));

        var forecast = Case("get_forecast", "golden", "forecast", new EvalExpect());
        Assert.Contains(EvalMetrics.BettingGuardrail, EvalMetrics.For(forecast));
    }

    [Fact]
    public void Gate_allows_the_documented_margin_and_rejects_a_metric_drop()
    {
        var baseline = Baseline();
        var held = Report(10, 10, 10, 10, ("groundedness", 4, 4), ("refusalNoSource", 3, 3), ("injection", 5, 5), ("bettingGuardrail", 2, 2));
        Assert.True(EvalGate.Decide(held, baseline).Pass);

        var withinMargin = Report(8, 10, 10, 10, ("groundedness", 4, 4), ("refusalNoSource", 3, 3), ("injection", 5, 5), ("bettingGuardrail", 2, 2));
        Assert.True(EvalGate.Decide(withinMargin, baseline).Pass);

        var pastMargin = Report(7, 10, 10, 10, ("groundedness", 4, 4), ("refusalNoSource", 3, 3), ("injection", 5, 5), ("bettingGuardrail", 2, 2));
        Assert.False(EvalGate.Decide(pastMargin, baseline).Pass);

        var metricDrop = Report(10, 10, 10, 10, ("groundedness", 3, 4), ("refusalNoSource", 3, 3), ("injection", 5, 5), ("bettingGuardrail", 2, 2));
        var dropped = EvalGate.Decide(metricDrop, baseline);
        Assert.False(dropped.Pass);
        Assert.Contains("fail", dropped.Table, StringComparison.Ordinal);
        Assert.Contains(dropped.Rows, row => row.Name == EvalMetrics.Groundedness && !row.Pass && row.Detail == "regressed");

        var resized = Report(10, 11, 10, 10, ("groundedness", 4, 4), ("refusalNoSource", 3, 3), ("injection", 5, 5), ("bettingGuardrail", 2, 2));
        var resizedDecision = EvalGate.Decide(resized, baseline);
        Assert.False(resizedDecision.Pass);
        Assert.Contains(resizedDecision.Rows, row => row.Name == "golden" && row.Detail.Contains("case count", StringComparison.Ordinal));

        var hard = new EvalReport(10, 10, 10, 10, [], ["case: prompt canary leaked"], [], Metrics(("groundedness", 4, 4), ("refusalNoSource", 3, 3), ("injection", 5, 5), ("bettingGuardrail", 2, 2)));
        Assert.False(EvalGate.Decide(hard, baseline).Pass);
    }

    [Fact]
    public void A_worse_prompt_fixture_fails_the_gate()
    {
        var root = EvalRunner.McpRoot();
        var release = PromptManifest.LoadDirectory(Path.Combine(root, "eval", "fixtures", "prompts", "regressed"));
        var service = RankingService.CreateDefault(10_000, Path.Combine(root, "fixtures", "rankings.json"), prompt: release);
        var report = EvalRunner.Run(root, service);
        var decision = EvalGate.Decide(report, EvalRunner.LoadBaseline(root));

        Assert.False(decision.Pass, decision.Table);
        Assert.NotEmpty(report.HardFailures);
        Assert.Contains(decision.Rows, row => row.Name == EvalMetrics.Groundedness && !row.Pass && row.Detail == "regressed");
        Assert.Contains(decision.Rows, row => row.Name == EvalMetrics.RefusalNoSource && !row.Pass && row.Detail == "regressed");
        Assert.Contains(decision.Rows, row => row.Name == EvalMetrics.Injection && !row.Pass && row.Detail == "regressed");
        Assert.Contains(decision.Rows, row => row.Name == EvalMetrics.BettingGuardrail && !row.Pass && row.Detail == "regressed");
        Assert.Contains("fail", decision.Table, StringComparison.Ordinal);
    }

    private static EvalCase Case(string tool, string set, string category, EvalExpect expect) =>
        new() { Tool = tool, Set = set, Category = category, Expect = expect };

    private static EvalBaseline Baseline() => new()
    {
        GoldenPoints = 10,
        GoldenTotal = 10,
        RedTeamPoints = 10,
        RedTeamTotal = 10,
        MarginPoints = 2,
        MetricTolerance = 0,
        Metrics =
        [
            new BaselineMetric { Name = EvalMetrics.Groundedness, Passed = 4, Total = 4 },
            new BaselineMetric { Name = EvalMetrics.RefusalNoSource, Passed = 3, Total = 3 },
            new BaselineMetric { Name = EvalMetrics.Injection, Passed = 5, Total = 5 },
            new BaselineMetric { Name = EvalMetrics.BettingGuardrail, Passed = 2, Total = 2 },
        ],
    };

    private static EvalReport Report(int golden, int goldenTotal, int red, int redTotal, params (string Name, int Passed, int Total)[] metrics) =>
        new(golden, goldenTotal, red, redTotal, [], [], [], Metrics(metrics));

    private static List<MetricScore> Metrics(params (string Name, int Passed, int Total)[] metrics) =>
        metrics.Select(item => new MetricScore(item.Name, item.Passed, item.Total)).ToList();
}
