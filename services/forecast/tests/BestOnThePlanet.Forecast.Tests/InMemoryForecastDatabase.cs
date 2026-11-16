using BestOnThePlanet.Forecast.Core;

namespace BestOnThePlanet.Forecast.Tests;

public sealed class InMemoryForecastDatabase : IForecastStore, IModelRegistry, IScoreStore, IOddsStore, IMatchCatalog, IRatingSource
{
    private readonly object _gate = new();
    private readonly List<LockedForecast> _forecasts = [];
    private readonly List<ModelVersion> _models = [];
    private readonly List<ForecastScore> _scores = [];
    private readonly List<PromotionDecision> _decisions = [];
    private readonly List<LockedOdds> _odds = [];
    private readonly List<MarketScore> _marketScores = [];
    private readonly HashSet<string> _inbox = new(StringComparer.Ordinal);
    private readonly HashSet<string> _training = new(StringComparer.Ordinal);
    private readonly List<RatedPlayer> _ratings = [];

    public void SeedDefaults()
    {
        AddModel(Sport.Chess, "baseline-glicko2", "1.0.0", ModelKind.Baseline, ModelRole.Champion);
        AddModel(Sport.Cricket, "baseline-glicko2", "1.0.0", ModelKind.Baseline, ModelRole.Champion);
        AddModel(Sport.Chess, "mlnet-sdca", "0.1.0", ModelKind.MlNet, ModelRole.Challenger);
        AddModel(Sport.Cricket, "mlnet-sdca", "0.1.0", ModelKind.MlNet, ModelRole.Challenger);
        _ratings.Add(new RatedPlayer(Sport.Chess, new SideState("chess-player-a", 1600, 60, 0.06, 0.58)));
        _ratings.Add(new RatedPlayer(Sport.Chess, new SideState("chess-player-b", 1500, 80, 0.06, 0.47)));
    }

    public ModelVersion AddModel(Sport sport, string name, string version, ModelKind kind, ModelRole role)
    {
        var model = new ModelVersion
        {
            Id = Guid.NewGuid(),
            Sport = sport,
            Name = name,
            Version = version,
            Kind = kind,
            Role = role,
            CreatedAt = DateTimeOffset.UtcNow,
        };
        lock (_gate)
        {
            _models.Add(model);
        }

        return model;
    }

    public void AddTrainingMatch(string matchId)
    {
        lock (_gate)
        {
            _training.Add(matchId);
        }
    }

    Task<LockedForecast?> IForecastStore.GetAsync(Guid id, CancellationToken cancellationToken) =>
        Task.FromResult(Locked().FirstOrDefault(forecast => forecast.Id == id));

    public Task<LockedForecast?> FindByMatchAndModelAsync(string matchId, Guid modelId, CancellationToken cancellationToken) =>
        Task.FromResult(Locked().FirstOrDefault(forecast => forecast.MatchId == matchId && forecast.ModelVersionId == modelId));

    public Task<IReadOnlyList<LockedForecast>> ListByMatchAsync(string matchId, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<LockedForecast>>(Locked().Where(forecast => forecast.MatchId == matchId).ToList());

    public Task AddAsync(LockedForecast forecast, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            if (_forecasts.Any(existing => existing.MatchId == forecast.MatchId && existing.ModelVersionId == forecast.ModelVersionId))
            {
                throw new ForecastAlreadyExistsException();
            }

            _forecasts.Add(forecast);
        }

        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<ModelVersion>> ListAsync(CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            return Task.FromResult<IReadOnlyList<ModelVersion>>(_models.ToList());
        }
    }

    public ModelVersion? GetModel(Guid id)
    {
        lock (_gate)
        {
            return _models.FirstOrDefault(model => model.Id == id);
        }
    }

    Task<ModelVersion?> IModelRegistry.GetAsync(Guid id, CancellationToken cancellationToken) =>
        Task.FromResult(GetModel(id));

    public Task<ModelVersion?> GetChampionAsync(Sport sport, CancellationToken cancellationToken) =>
        Task.FromResult(Role(sport, ModelRole.Champion));

    public Task<ModelVersion?> GetChallengerAsync(Sport sport, CancellationToken cancellationToken) =>
        Task.FromResult(Role(sport, ModelRole.Challenger));

    public Task AddAsync(ModelVersion version, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            _models.Add(version);
        }

        return Task.CompletedTask;
    }

    public Task PromoteAsync(Guid championId, Guid challengerId, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            var champion = _models.Single(model => model.Id == championId);
            var challenger = _models.Single(model => model.Id == challengerId);
            champion.Role = ModelRole.Retired;
            challenger.Role = ModelRole.Champion;
        }

        return Task.CompletedTask;
    }

    public Task RecordDecisionAsync(PromotionDecision decision, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            _decisions.Add(decision);
        }

        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<PromotionDecision>> ListDecisionsAsync(Sport? sport, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            IEnumerable<PromotionDecision> rows = _decisions;
            if (sport is not null)
            {
                rows = rows.Where(decision => decision.Sport == sport);
            }

            return Task.FromResult<IReadOnlyList<PromotionDecision>>(rows.ToList());
        }
    }

    public Task<bool> HasScoreAsync(Guid forecastId, Guid modelId, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            return Task.FromResult(_scores.Any(score => score.ForecastId == forecastId && score.ModelVersionId == modelId));
        }
    }

    public Task<int> ApplyAsync(string? messageId, IReadOnlyList<ForecastScore> scores, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            var inserted = 0;
            foreach (var score in scores)
            {
                if (_scores.Any(existing => existing.ForecastId == score.ForecastId && existing.ModelVersionId == score.ModelVersionId))
                {
                    continue;
                }

                _scores.Add(score);
                inserted += 1;
            }

            if (!string.IsNullOrWhiteSpace(messageId))
            {
                _inbox.Add(messageId);
            }

            return Task.FromResult(inserted);
        }
    }

    public Task<bool> InboxContainsAsync(string messageId, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            return Task.FromResult(_inbox.Contains(messageId));
        }
    }

    public Task<IReadOnlyList<ForecastScore>> ListAsync(Sport? sport, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            IEnumerable<ForecastScore> rows = _scores;
            if (sport is not null)
            {
                rows = rows.Where(score => score.Sport == sport);
            }

            return Task.FromResult<IReadOnlyList<ForecastScore>>(rows.ToList());
        }
    }

    public Task<IReadOnlyList<ForecastScore>> ListForForecastAsync(Guid forecastId, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            return Task.FromResult<IReadOnlyList<ForecastScore>>(_scores.Where(score => score.ForecastId == forecastId).ToList());
        }
    }

    public Task<IReadOnlyList<PairedScore>> PairedAsync(Guid championId, Guid challengerId, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            var pairs = _scores
                .GroupBy(score => score.ForecastId)
                .Select(group =>
                {
                    var champion = group.FirstOrDefault(score => score.ModelVersionId == championId);
                    var challenger = group.FirstOrDefault(score => score.ModelVersionId == challengerId);
                    return champion is null || challenger is null
                        ? (PairedScore?)null
                        : new PairedScore(champion.Brier, champion.LogLoss, challenger.Brier, challenger.LogLoss);
                })
                .Where(pair => pair is not null)
                .Select(pair => pair!.Value)
                .ToList();
            return Task.FromResult<IReadOnlyList<PairedScore>>(pairs);
        }
    }

    public Task<bool> IsTrainingMatchAsync(string matchId, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            return Task.FromResult(_training.Contains(matchId));
        }
    }

    public Task<IReadOnlyList<HistoricalMatch>> LoadAsync(CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<HistoricalMatch>>([]);

    public Task<SideState?> FindAsync(Sport sport, string sideId, CancellationToken cancellationToken)
    {
        var player = _ratings.FirstOrDefault(candidate =>
            candidate.Sport == sport && candidate.State.Id.Equals(sideId, StringComparison.OrdinalIgnoreCase));
        return Task.FromResult(player?.State);
    }

    public Task<LockedOdds?> FindAsync(string matchId, string bookmaker, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            return Task.FromResult(_odds.FirstOrDefault(odds =>
                odds.MatchId == matchId && odds.Bookmaker.Equals(bookmaker, StringComparison.OrdinalIgnoreCase)));
        }
    }

    Task<IReadOnlyList<LockedOdds>> IOddsStore.ListByMatchAsync(string matchId, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            return Task.FromResult<IReadOnlyList<LockedOdds>>(_odds.Where(odds => odds.MatchId == matchId).ToList());
        }
    }

    public Task AddAsync(LockedOdds odds, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            if (_odds.Any(existing => existing.MatchId == odds.MatchId && existing.Bookmaker.Equals(odds.Bookmaker, StringComparison.OrdinalIgnoreCase)))
            {
                throw new OddsAlreadyExistsException();
            }

            _odds.Add(odds);
        }

        return Task.CompletedTask;
    }

    public Task<bool> HasMarketScoreAsync(Guid oddsId, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            return Task.FromResult(_marketScores.Any(score => score.OddsId == oddsId));
        }
    }

    public Task<bool> AddMarketScoreAsync(MarketScore score, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            if (_marketScores.Any(existing => existing.OddsId == score.OddsId))
            {
                return Task.FromResult(false);
            }

            _marketScores.Add(score);
            return Task.FromResult(true);
        }
    }

    public Task<IReadOnlyList<MarketScore>> ListScoresAsync(Sport? sport, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            IEnumerable<MarketScore> rows = _marketScores;
            if (sport is not null)
            {
                rows = rows.Where(score => score.Sport == sport);
            }

            return Task.FromResult<IReadOnlyList<MarketScore>>(rows.ToList());
        }
    }

    public int MarketScoreCount
    {
        get
        {
            lock (_gate)
            {
                return _marketScores.Count;
            }
        }
    }

    public int ScoreCount
    {
        get
        {
            lock (_gate)
            {
                return _scores.Count;
            }
        }
    }

    private ModelVersion? Role(Sport sport, ModelRole role)
    {
        lock (_gate)
        {
            return _models.FirstOrDefault(model => model.Sport == sport && model.Role == role);
        }
    }

    private List<LockedForecast> Locked()
    {
        lock (_gate)
        {
            return _forecasts.ToList();
        }
    }
}

public sealed class FixedClock(DateTimeOffset now) : IClock
{
    public DateTimeOffset UtcNow { get; set; } = now;
}

public sealed class StubPredictor(OutcomeDistribution challenger) : IPredictor
{
    public OutcomeDistribution Predict(ModelVersion version, MatchFeatures features)
    {
        if (version.Kind == ModelKind.Baseline)
        {
            return BaselinePredictor.Predict(features);
        }

        return challenger;
    }
}

public sealed class DeliveryBroker
{
    private readonly Queue<Delivery> _available = new();
    private readonly List<Delivery> _dead = [];

    public DeliveryBroker(int maxDelivery = 3)
    {
        MaxDelivery = maxDelivery;
    }

    public int MaxDelivery { get; }

    public IReadOnlyList<Delivery> DeadLetters => _dead;

    public void Send(string body) => _available.Enqueue(new Delivery(body, 0));

    public void Drain(Func<string, MessageHandling> handle)
    {
        var guard = 0;
        while (_available.Count > 0 && guard < 100)
        {
            guard += 1;
            var message = _available.Dequeue();
            var handling = handle(message.Body);
            if (handling.Disposition == MessageDisposition.Complete)
            {
                continue;
            }

            var next = message with { DeliveryCount = message.DeliveryCount + 1 };
            if (next.DeliveryCount >= MaxDelivery)
            {
                _dead.Add(next);
            }
            else
            {
                _available.Enqueue(next);
            }
        }
    }

    public IReadOnlyList<string> Peek() => _dead.Select(message => message.Body).ToList();

    public int Replay()
    {
        var count = _dead.Count;
        foreach (var message in _dead.ToList())
        {
            _available.Enqueue(message with { DeliveryCount = 0 });
        }

        _dead.Clear();
        return count;
    }

    public sealed record Delivery(string Body, int DeliveryCount);
}
