namespace BestOnThePlanet.Forecast.Core;

/// <summary>Sports this prototype forecasts. Chess is win/draw/loss. Cricket is win/loss.</summary>
public enum Sport
{
    Chess,
    Cricket,
}

public enum MatchOutcome
{
    SideA,
    Draw,
    SideB,
}

public enum ModelKind
{
    Baseline,
    MlNet,
}

public enum ModelRole
{
    Champion,
    Challenger,
    Retired,
}

/// <summary>Which side is at home. Chess uses <see cref="HomeAdvantage.Neutral"/>.</summary>
public enum HomeAdvantage
{
    Neutral,
    SideA,
    SideB,
}

/// <summary>Which side has the white pieces. Cricket uses <see cref="PieceColour.NotApplicable"/>.</summary>
public enum PieceColour
{
    NotApplicable,
    SideAWhite,
    SideBWhite,
}

public enum ForecastRejection
{
    Invalid,
    AfterStart,
    NoChampion,
    TrainingRow,
}

/// <summary>Pre-match state for one side. Form is a recency-weighted score rate in [0, 1].</summary>
public sealed record SideState(string Id, double Rating, double Rd, double Sigma, double Form)
{
    public SideState Normalised()
    {
        if (string.IsNullOrWhiteSpace(Id))
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, "Each side needs an id.");
        }

        if (!double.IsFinite(Rating) || !double.IsFinite(Rd) || Rd < 0 || !double.IsFinite(Sigma) || Sigma < 0)
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, $"Rating state for {Id} is not usable.");
        }

        var form = double.IsFinite(Form) ? Math.Clamp(Form, 0, 1) : 0.5;
        return new SideState(Id.Trim(), Rating, Rd, Sigma, form);
    }
}

/// <summary>
/// Features available before the match starts. The outcome is not a feature.
/// Home is the cricket term. Colour is the chess term. The other stays neutral.
/// </summary>
public sealed record MatchFeatures(
    Sport Sport,
    SideState SideA,
    SideState SideB,
    HomeAdvantage Home,
    PieceColour Colour)
{
    public void EnsureSportRules()
    {
        if (SideA.Id.Equals(SideB.Id, StringComparison.Ordinal))
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, "The two sides must be different players.");
        }

        if (Sport == Sport.Chess && Home != HomeAdvantage.Neutral)
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, "Chess has no home side. Set home to neutral and set the colour.");
        }

        if (Sport == Sport.Cricket && Colour != PieceColour.NotApplicable)
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, "Cricket has no piece colour. Set colour to not applicable and set home.");
        }

        if (Sport == Sport.Chess && Colour == PieceColour.NotApplicable)
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, "A chess forecast needs to know which side has white.");
        }
    }
}

public sealed record OutcomeProbability(string Id, double Probability);

/// <summary>A full distribution. Chess order is side_a, draw, side_b. Cricket order is side_a, side_b.</summary>
public sealed record OutcomeDistribution(Sport Sport, IReadOnlyList<OutcomeProbability> Outcomes)
{
    public static IReadOnlyList<string> Labels(Sport sport) =>
        sport == Sport.Chess ? ["side_a", "draw", "side_b"] : ["side_a", "side_b"];

    public static OutcomeDistribution FromLabelMap(Sport sport, IReadOnlyDictionary<string, double> probabilities)
    {
        var outcomes = Labels(sport)
            .Select(label => new OutcomeProbability(label, probabilities.TryGetValue(label, out var value) ? value : 0))
            .ToList();
        return new OutcomeDistribution(sport, outcomes).Normalised();
    }

    public OutcomeDistribution Normalised()
    {
        var cleaned = Outcomes
            .Select(outcome => outcome with
            {
                Probability = double.IsFinite(outcome.Probability) ? Math.Max(0, outcome.Probability) : 0,
            })
            .ToList();
        var sum = cleaned.Sum(outcome => outcome.Probability);
        if (sum <= 0)
        {
            var even = 1.0 / cleaned.Count;
            return new OutcomeDistribution(Sport, cleaned.Select(outcome => outcome with { Probability = even }).ToList());
        }

        return new OutcomeDistribution(Sport, cleaned.Select(outcome => outcome with { Probability = outcome.Probability / sum }).ToList());
    }

    public double ProbabilityOf(string id) =>
        Outcomes.FirstOrDefault(outcome => outcome.Id == id)?.Probability ?? 0;

    public int IndexOf(MatchOutcome outcome)
    {
        var id = outcome switch
        {
            MatchOutcome.SideA => "side_a",
            MatchOutcome.Draw => "draw",
            MatchOutcome.SideB => "side_b",
            _ => "",
        };
        return Outcomes.ToList().FindIndex(item => item.Id == id);
    }

    public double[] ToArray() => Outcomes.Select(outcome => outcome.Probability).ToArray();
}

public sealed class ModelVersion
{
    public required Guid Id { get; init; }

    public required Sport Sport { get; init; }

    public required string Name { get; init; }

    public required string Version { get; init; }

    public required ModelKind Kind { get; init; }

    public ModelRole Role { get; set; }

    public string? ArtifactPath { get; init; }

    public required DateTimeOffset CreatedAt { get; init; }
}

public sealed record LockedForecast(
    Guid Id,
    string MatchId,
    Sport Sport,
    DateTimeOffset StartsAt,
    DateTimeOffset LockedAt,
    Guid ModelVersionId,
    MatchFeatures Features,
    OutcomeDistribution Distribution);

public sealed record ForecastScore(
    Guid Id,
    Guid ForecastId,
    string MatchId,
    Sport Sport,
    Guid ModelVersionId,
    string ModelName,
    OutcomeDistribution Distribution,
    MatchOutcome Actual,
    double Brier,
    double LogLoss,
    bool Correct,
    DateTimeOffset ScoredAt);

public sealed record PromotionPolicy(int MinimumSample, double BrierMargin, double LogLossMargin)
{
    public static PromotionPolicy Default { get; } = new(30, 0.005, 0.01);

    public PromotionPolicy Validated()
    {
        if (MinimumSample < 1)
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, "The promotion sample minimum must be at least 1.");
        }

        if (BrierMargin < 0 || LogLossMargin < 0 || !double.IsFinite(BrierMargin) || !double.IsFinite(LogLossMargin))
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, "Promotion margins must be zero or positive.");
        }

        return this;
    }
}

public readonly record struct PairedScore(
    double ChampionBrier,
    double ChampionLogLoss,
    double ChallengerBrier,
    double ChallengerLogLoss);

public sealed record PromotionDecision(
    Guid Id,
    Sport Sport,
    Guid ChampionId,
    Guid ChallengerId,
    string ChampionName,
    string ChallengerName,
    int SampleSize,
    double ChampionBrier,
    double ChallengerBrier,
    double ChampionLogLoss,
    double ChallengerLogLoss,
    double BrierMargin,
    double LogLossMargin,
    int MinimumSample,
    bool Promoted,
    string Reason,
    DateTimeOffset DecidedAt);

public sealed record HistoricalMatch(
    string MatchId,
    Sport Sport,
    DateTimeOffset StartsAt,
    MatchFeatures Features,
    MatchOutcome Outcome);

public sealed record MatchResultMessage(
    string MatchId,
    Sport Sport,
    MatchOutcome Outcome,
    DateTimeOffset? FinishedAt);

public enum MessageDisposition
{
    Complete,
    Abandon,
}

public sealed record MessageHandling(MessageDisposition Disposition, string Detail)
{
    public static MessageHandling Complete(string detail) => new(MessageDisposition.Complete, detail);

    public static MessageHandling Abandon(string detail) => new(MessageDisposition.Abandon, detail);
}

public sealed class ForecastRejectedException : Exception
{
    public ForecastRejectedException(ForecastRejection reason, string message)
        : base(message)
    {
        Reason = reason;
    }

    public ForecastRejection Reason { get; }
}

public interface IClock
{
    DateTimeOffset UtcNow { get; }
}

public sealed class SystemClock : IClock
{
    public DateTimeOffset UtcNow => DateTimeOffset.UtcNow;
}
