using System.Text;
using System.Text.Json;

namespace BestOnThePlanet.Forecast.Core;

public sealed record BacktestOptions(int MinimumTrainRows, int TestWindow, int MinimumTail)
{
    public static BacktestOptions Default { get; } = new(48, 16, 8);
}

public sealed record FoldReport(
    Sport Sport,
    int Fold,
    int TrainCount,
    int TestCount,
    DateTimeOffset TrainMaxStartsAt,
    DateTimeOffset TestMinStartsAt,
    IReadOnlyList<string> TrainMatchIds,
    IReadOnlyList<string> TestMatchIds,
    string? MlSkippedReason);

public sealed record ModelFoldMetrics(string Model, int Fold, AggregateMetrics Metrics);

public sealed record BacktestReport(
    DateTimeOffset GeneratedAt,
    string Source,
    BacktestOptions Options,
    IReadOnlyList<FoldReport> Folds,
    IReadOnlyList<SportModelReport> Sports);

public sealed record SportModelReport(
    Sport Sport,
    string Model,
    AggregateMetrics Metrics,
    IReadOnlyList<ModelFoldMetrics> Folds);

public sealed class BacktestRunner(IModelTrainer trainer, IClock clock)
{
    public BacktestReport Run(IReadOnlyList<HistoricalMatch> matches, BacktestOptions options, string source)
    {
        var folds = new List<FoldReport>();
        var scored = new List<(Sport Sport, string Model, int Fold, ForecastScore Score)>();
        foreach (var sport in new[] { Sport.Chess, Sport.Cricket })
        {
            var ordered = matches
                .Where(match => match.Sport == sport)
                .OrderBy(match => match.StartsAt)
                .ThenBy(match => match.MatchId, StringComparer.Ordinal)
                .ToList();
            var fold = 0;
            var trainEnd = options.MinimumTrainRows;
            while (trainEnd < ordered.Count)
            {
                var testEnd = Math.Min(ordered.Count, trainEnd + options.TestWindow);
                if (testEnd - trainEnd < options.MinimumTail && testEnd != ordered.Count)
                {
                    break;
                }

                if (testEnd == trainEnd)
                {
                    break;
                }

                var train = ordered.Take(trainEnd).ToList();
                var test = ordered.Skip(trainEnd).Take(testEnd - trainEnd).ToList();
                var trainMax = train.Max(match => match.StartsAt);
                var testMin = test.Min(match => match.StartsAt);
                if (trainMax >= testMin)
                {
                    throw new InvalidOperationException(
                        $"Fold {fold} for {sport} leaks: training runs through {trainMax:O} and testing starts at {testMin:O}.");
                }

                var overlap = train.Select(match => match.MatchId).Intersect(test.Select(match => match.MatchId), StringComparer.Ordinal).ToList();
                if (overlap.Count > 0)
                {
                    throw new InvalidOperationException($"Fold {fold} for {sport} reuses match ids: {string.Join(", ", overlap)}.");
                }

                string? skipped = null;
                ITrainedModel? model = null;
                try
                {
                    model = trainer.Train(sport, train);
                }
                catch (InsufficientTrainingDataException ex)
                {
                    skipped = ex.Message;
                }

                folds.Add(new FoldReport(
                    sport,
                    fold,
                    train.Count,
                    test.Count,
                    trainMax,
                    testMin,
                    train.Select(match => match.MatchId).ToList(),
                    test.Select(match => match.MatchId).ToList(),
                    skipped));

                foreach (var match in test)
                {
                    scored.Add((sport, "baseline-glicko2", fold, ScoreOf("baseline-glicko2", match, BaselinePredictor.Predict(match.Features))));
                    if (model is not null)
                    {
                        scored.Add((sport, model.Name, fold, ScoreOf(model.Name, match, model.Predict(match.Features))));
                    }
                }

                fold += 1;
                if (testEnd == ordered.Count)
                {
                    break;
                }

                trainEnd = testEnd;
            }
        }

        var sports = scored
            .GroupBy(row => (row.Sport, row.Model))
            .Select(group => new SportModelReport(
                group.Key.Sport,
                group.Key.Model,
                Scoring.Aggregate(group.Select(row => row.Score).ToList()),
                group.GroupBy(row => row.Fold)
                    .Select(foldGroup => new ModelFoldMetrics(
                        group.Key.Model,
                        foldGroup.Key,
                        Scoring.Aggregate(foldGroup.Select(row => row.Score).ToList())))
                    .OrderBy(foldGroup => foldGroup.Fold)
                    .ToList()))
            .OrderBy(report => report.Sport)
            .ThenBy(report => report.Model, StringComparer.Ordinal)
            .ToList();

        return new BacktestReport(clock.UtcNow, source, options, folds, sports);
    }

    private static ForecastScore ScoreOf(string model, HistoricalMatch match, OutcomeDistribution distribution)
    {
        var scored = Scoring.Score(distribution, match.Outcome)
            ?? throw new InvalidOperationException($"No score for {match.MatchId}.");
        return new ForecastScore(
            Guid.Empty,
            Guid.Empty,
            match.MatchId,
            match.Sport,
            Guid.Empty,
            model,
            distribution,
            match.Outcome,
            scored.Brier,
            scored.LogLoss,
            scored.Correct,
            match.StartsAt);
    }
}

public sealed class InsufficientTrainingDataException : Exception
{
    public InsufficientTrainingDataException(string message)
        : base(message)
    {
    }
}

public static class BacktestReportWriter
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    public static async Task WriteAsync(BacktestReport report, string directory, CancellationToken cancellationToken)
    {
        Directory.CreateDirectory(directory);
        var jsonPath = Path.Combine(directory, "backtest.json");
        var markdownPath = Path.Combine(directory, "backtest.md");
        await File.WriteAllTextAsync(jsonPath, JsonSerializer.Serialize(report, JsonOptions), cancellationToken);
        await File.WriteAllTextAsync(markdownPath, ToMarkdown(report), cancellationToken);
    }

    public static string ToMarkdown(BacktestReport report)
    {
        var builder = new StringBuilder();
        builder.AppendLine("# Forecast backtest");
        builder.AppendLine();
        builder.AppendLine("Synthetic fixture only. This is not a claim about real chess or cricket, and it is not a public tip.");
        builder.AppendLine();
        builder.AppendLine($"Generated at **{report.GeneratedAt:O}** from `{report.Source}`.");
        builder.AppendLine();
        builder.AppendLine("Each sport is split on its own timeline. A fold trains on every earlier match and tests the next window. The training maximum start is strictly before the test minimum start, and no match id is in both. The ML.NET model is fit again on each training window. The baseline is the Glicko-2 expected score and is not fit. Metrics below use the test windows only.");
        builder.AppendLine();
        builder.AppendLine($"Minimum training rows: **{report.Options.MinimumTrainRows}**. Test window: **{report.Options.TestWindow}**.");
        builder.AppendLine();
        builder.AppendLine("Lower Brier and lower log loss are better. Brier is the multiclass sum of squared errors. Log loss is the natural log of the probability on the outcome that happened, floored at 1e-15.");
        builder.AppendLine();
        builder.AppendLine("## Comparison");
        builder.AppendLine();
        builder.AppendLine("| Sport | Model | n | Accuracy | Brier | Log loss |");
        builder.AppendLine("| --- | --- | ---: | ---: | ---: | ---: |");
        foreach (var sport in report.Sports)
        {
            var metrics = sport.Metrics;
            builder.AppendLine($"| {sport.Sport.ToString().ToLowerInvariant()} | {sport.Model} | {metrics.Counted} | {Format(metrics.Accuracy)} | {Format(metrics.Brier)} | {Format(metrics.LogLoss)} |");
        }

        builder.AppendLine();
        builder.AppendLine("## Folds");
        builder.AppendLine();
        builder.AppendLine("| Sport | Fold | Train | Test | Train through | Test from | ML |");
        builder.AppendLine("| --- | ---: | ---: | ---: | --- | --- | --- |");
        foreach (var fold in report.Folds)
        {
            builder.AppendLine($"| {fold.Sport.ToString().ToLowerInvariant()} | {fold.Fold} | {fold.TrainCount} | {fold.TestCount} | {fold.TrainMaxStartsAt:yyyy-MM-dd} | {fold.TestMinStartsAt:yyyy-MM-dd} | {fold.MlSkippedReason ?? "fit"} |");
        }

        builder.AppendLine();
        builder.AppendLine("## Calibration");
        builder.AppendLine();
        builder.AppendLine("Bins are on the favourite's probability. Observed is how often that favourite happened.");
        builder.AppendLine();
        foreach (var sport in report.Sports)
        {
            builder.AppendLine($"### {sport.Sport.ToString().ToLowerInvariant()} / {sport.Model}");
            builder.AppendLine();
            builder.AppendLine("| Bin | n | Mean predicted | Observed |");
            builder.AppendLine("| --- | ---: | ---: | ---: |");
            foreach (var bucket in sport.Metrics.Calibration.Where(bucket => bucket.Count > 0))
            {
                builder.AppendLine($"| {bucket.Label} | {bucket.Count} | {Format(bucket.MeanPredicted)} | {Format(bucket.Observed)} |");
            }

            builder.AppendLine();
        }

        builder.AppendLine("The site's public pages are unchanged. These numbers stay in this report.");
        return builder.ToString();
    }

    private static string Format(double? value) => value is null || !double.IsFinite(value.Value) ? "" : value.Value.ToString("0.0000");
}
