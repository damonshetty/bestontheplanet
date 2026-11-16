namespace BestOnThePlanet.Forecast.Infrastructure.Persistence;

public sealed class ModelVersionEntity
{
    public Guid Id { get; set; }

    public string Sport { get; set; } = "";

    public string Name { get; set; } = "";

    public string Version { get; set; } = "";

    public string Kind { get; set; } = "";

    public string Role { get; set; } = "";

    public string? ArtifactPath { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class ForecastEntity
{
    public Guid Id { get; set; }

    public string MatchId { get; set; } = "";

    public string Sport { get; set; } = "";

    public DateTimeOffset StartsAt { get; set; }

    public DateTimeOffset LockedAt { get; set; }

    public Guid ModelVersionId { get; set; }

    public ModelVersionEntity? ModelVersion { get; set; }

    public string FeaturesJson { get; set; } = "";

    public string ProbabilitiesJson { get; set; } = "";
}

public sealed class ForecastScoreEntity
{
    public Guid Id { get; set; }

    public Guid ForecastId { get; set; }

    public string MatchId { get; set; } = "";

    public string Sport { get; set; } = "";

    public Guid ModelVersionId { get; set; }

    public string ModelName { get; set; } = "";

    public string ProbabilitiesJson { get; set; } = "";

    public string Actual { get; set; } = "";

    public double Brier { get; set; }

    public double LogLoss { get; set; }

    public bool Correct { get; set; }

    public DateTimeOffset ScoredAt { get; set; }
}

public sealed class PromotionDecisionEntity
{
    public Guid Id { get; set; }

    public string Sport { get; set; } = "";

    public Guid ChampionId { get; set; }

    public Guid ChallengerId { get; set; }

    public string ChampionName { get; set; } = "";

    public string ChallengerName { get; set; } = "";

    public int SampleSize { get; set; }

    public double ChampionBrier { get; set; }

    public double ChallengerBrier { get; set; }

    public double ChampionLogLoss { get; set; }

    public double ChallengerLogLoss { get; set; }

    public double BrierMargin { get; set; }

    public double LogLossMargin { get; set; }

    public int MinimumSample { get; set; }

    public bool Promoted { get; set; }

    public string Reason { get; set; } = "";

    public DateTimeOffset DecidedAt { get; set; }
}

public sealed class InboxEntity
{
    public string MessageId { get; set; } = "";

    public DateTimeOffset ProcessedAt { get; set; }
}

public sealed class LockedOddsEntity
{
    public Guid Id { get; set; }

    public string MatchId { get; set; } = "";

    public string Sport { get; set; } = "";

    public string Bookmaker { get; set; } = "";

    public string Source { get; set; } = "";

    public DateTimeOffset CapturedAt { get; set; }

    public DateTimeOffset StartsAt { get; set; }

    public DateTimeOffset LockedAt { get; set; }

    public string Method { get; set; } = "";

    public string PricesJson { get; set; } = "";

    public string ImpliedJson { get; set; } = "";

    public double Overround { get; set; }
}

public sealed class MarketScoreEntity
{
    public Guid Id { get; set; }

    public Guid OddsId { get; set; }

    public string MatchId { get; set; } = "";

    public string Sport { get; set; } = "";

    public string Bookmaker { get; set; } = "";

    public DateTimeOffset StartsAt { get; set; }

    public string ProbabilitiesJson { get; set; } = "";

    public string Actual { get; set; } = "";

    public double Brier { get; set; }

    public double LogLoss { get; set; }

    public bool Correct { get; set; }

    public DateTimeOffset ScoredAt { get; set; }
}
