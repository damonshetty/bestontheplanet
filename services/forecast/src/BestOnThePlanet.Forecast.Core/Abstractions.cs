namespace BestOnThePlanet.Forecast.Core;

public interface IForecastStore
{
    Task<LockedForecast?> GetAsync(Guid id, CancellationToken cancellationToken);

    Task<LockedForecast?> FindByMatchAndModelAsync(string matchId, Guid modelId, CancellationToken cancellationToken);

    Task<IReadOnlyList<LockedForecast>> ListByMatchAsync(string matchId, CancellationToken cancellationToken);

    Task AddAsync(LockedForecast forecast, CancellationToken cancellationToken);
}

public interface IModelRegistry
{
    Task<IReadOnlyList<ModelVersion>> ListAsync(CancellationToken cancellationToken);

    Task<ModelVersion?> GetAsync(Guid id, CancellationToken cancellationToken);

    Task<ModelVersion?> GetChampionAsync(Sport sport, CancellationToken cancellationToken);

    Task<ModelVersion?> GetChallengerAsync(Sport sport, CancellationToken cancellationToken);

    Task AddAsync(ModelVersion version, CancellationToken cancellationToken);

    Task PromoteAsync(Guid championId, Guid challengerId, CancellationToken cancellationToken);

    Task RecordDecisionAsync(PromotionDecision decision, CancellationToken cancellationToken);

    Task<IReadOnlyList<PromotionDecision>> ListDecisionsAsync(Sport? sport, CancellationToken cancellationToken);
}

public interface IOddsStore
{
    Task<LockedOdds?> FindAsync(string matchId, string bookmaker, CancellationToken cancellationToken);

    Task<IReadOnlyList<LockedOdds>> ListByMatchAsync(string matchId, CancellationToken cancellationToken);

    Task AddAsync(LockedOdds odds, CancellationToken cancellationToken);

    Task<bool> HasMarketScoreAsync(Guid oddsId, CancellationToken cancellationToken);

    Task<bool> AddMarketScoreAsync(MarketScore score, CancellationToken cancellationToken);

    Task<IReadOnlyList<MarketScore>> ListScoresAsync(Sport? sport, CancellationToken cancellationToken);
}

public sealed class OddsAlreadyExistsException : Exception
{
    public OddsAlreadyExistsException()
        : base("Those bookmaker odds are already locked for this match.")
    {
    }
}

public interface IScoreStore
{
    Task<bool> HasScoreAsync(Guid forecastId, Guid modelId, CancellationToken cancellationToken);

    Task<int> ApplyAsync(string? messageId, IReadOnlyList<ForecastScore> scores, CancellationToken cancellationToken);

    Task<bool> InboxContainsAsync(string messageId, CancellationToken cancellationToken);

    Task<IReadOnlyList<ForecastScore>> ListAsync(Sport? sport, CancellationToken cancellationToken);

    Task<IReadOnlyList<ForecastScore>> ListForForecastAsync(Guid forecastId, CancellationToken cancellationToken);

    Task<IReadOnlyList<PairedScore>> PairedAsync(Guid championId, Guid challengerId, CancellationToken cancellationToken);
}

public interface IPredictor
{
    OutcomeDistribution Predict(ModelVersion version, MatchFeatures features);
}

public interface IRatingSource
{
    Task<SideState?> FindAsync(Sport sport, string sideId, CancellationToken cancellationToken);
}

public interface IMatchCatalog
{
    Task<bool> IsTrainingMatchAsync(string matchId, CancellationToken cancellationToken);

    Task<IReadOnlyList<HistoricalMatch>> LoadAsync(CancellationToken cancellationToken);
}

public sealed class EmptyMatchCatalog : IMatchCatalog
{
    public Task<bool> IsTrainingMatchAsync(string matchId, CancellationToken cancellationToken) =>
        Task.FromResult(false);

    public Task<IReadOnlyList<HistoricalMatch>> LoadAsync(CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<HistoricalMatch>>([]);
}

public sealed class StaticRatingSource(IReadOnlyList<RatedPlayer> players) : IRatingSource
{
    public Task<SideState?> FindAsync(Sport sport, string sideId, CancellationToken cancellationToken)
    {
        var player = players.FirstOrDefault(candidate =>
            candidate.Sport == sport && candidate.State.Id.Equals(sideId, StringComparison.OrdinalIgnoreCase));
        return Task.FromResult(player?.State);
    }
}

public sealed record RatedPlayer(Sport Sport, SideState State);

/// <summary>A model fitted on one training window. The backtest fits a fresh one per fold.</summary>
public interface ITrainedModel
{
    string Name { get; }

    OutcomeDistribution Predict(MatchFeatures features);

    void Save(string path);
}

public interface IModelTrainer
{
    ITrainedModel Train(Sport sport, IReadOnlyList<HistoricalMatch> training);
}
