namespace BestOnThePlanet.Forecast.Core;

public sealed record ForecastRequest(
    string MatchId,
    Sport Sport,
    DateTimeOffset StartsAt,
    SideState? SideA,
    SideState? SideB,
    string? SideAId,
    string? SideBId,
    HomeAdvantage Home,
    PieceColour Colour);

public sealed record LockResult(LockedForecast Forecast, bool AlreadyLocked);

public static class LockRules
{
    public static void EnsureBeforeStart(DateTimeOffset now, DateTimeOffset startsAt)
    {
        if (now >= startsAt)
        {
            throw new ForecastRejectedException(
                ForecastRejection.AfterStart,
                "A forecast cannot be locked at or after the match start.");
        }
    }
}

public sealed class ForecastService(
    IForecastStore store,
    IModelRegistry registry,
    IPredictor predictor,
    IRatingSource ratings,
    IMatchCatalog catalog,
    IClock clock)
{
    public async Task<LockResult> LockAsync(ForecastRequest request, CancellationToken cancellationToken)
    {
        using var activity = ForecastTelemetry.Activity.StartActivity("forecast.lock");
        activity?.SetTag("sport", request.Sport.ToString());
        activity?.SetTag("match.id", request.MatchId);

        if (string.IsNullOrWhiteSpace(request.MatchId))
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, "matchId is required.");
        }

        var matchId = request.MatchId.Trim();
        if (await catalog.IsTrainingMatchAsync(matchId, cancellationToken))
        {
            ForecastTelemetry.ForecastsRejected.Add(1);
            throw new ForecastRejectedException(
                ForecastRejection.TrainingRow,
                "This match id is in the training fixture. A locked forecast has to be a new match, so a challenger is not scored on rows it trained on.");
        }

        var champion = await registry.GetChampionAsync(request.Sport, cancellationToken);
        if (champion is null)
        {
            throw new ForecastRejectedException(ForecastRejection.NoChampion, $"No champion model is registered for {request.Sport}.");
        }

        var existing = await store.FindByMatchAndModelAsync(matchId, champion.Id, cancellationToken);
        if (existing is not null)
        {
            return new LockResult(existing, true);
        }

        try
        {
            LockRules.EnsureBeforeStart(clock.UtcNow, request.StartsAt);
        }
        catch (ForecastRejectedException)
        {
            ForecastTelemetry.ForecastsRejected.Add(1);
            throw;
        }

        var features = await ResolveFeaturesAsync(request, cancellationToken);
        var distribution = predictor.Predict(champion, features);
        var locked = new LockedForecast(
            Guid.NewGuid(),
            matchId,
            request.Sport,
            request.StartsAt,
            clock.UtcNow,
            champion.Id,
            features,
            distribution);

        try
        {
            await store.AddAsync(locked, cancellationToken);
        }
        catch (ForecastAlreadyExistsException)
        {
            var raced = await store.FindByMatchAndModelAsync(matchId, champion.Id, cancellationToken);
            if (raced is not null)
            {
                return new LockResult(raced, true);
            }

            throw;
        }

        ForecastTelemetry.ForecastsLocked.Add(1);
        return new LockResult(locked, false);
    }

    private async Task<MatchFeatures> ResolveFeaturesAsync(ForecastRequest request, CancellationToken cancellationToken)
    {
        var sideA = request.SideA ?? await LookupAsync(request.Sport, request.SideAId, "side A", cancellationToken);
        var sideB = request.SideB ?? await LookupAsync(request.Sport, request.SideBId, "side B", cancellationToken);
        var features = new MatchFeatures(request.Sport, sideA.Normalised(), sideB.Normalised(), request.Home, request.Colour);
        features.EnsureSportRules();
        return features;
    }

    private async Task<SideState> LookupAsync(Sport sport, string? sideId, string label, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(sideId))
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, $"{label} needs a rating or an id that can be looked up.");
        }

        var found = await ratings.FindAsync(sport, sideId.Trim(), cancellationToken);
        if (found is null)
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, $"No pre-match rating is available for {sideId}.");
        }

        return found;
    }
}

public sealed class ForecastAlreadyExistsException : Exception
{
    public ForecastAlreadyExistsException()
        : base("That match already has a locked forecast for this model.")
    {
    }
}

public sealed class ResultScoringService(
    IForecastStore forecasts,
    IModelRegistry registry,
    IScoreStore scores,
    IOddsStore odds,
    IPredictor predictor,
    IClock clock)
{
    public async Task<MessageHandling> HandleAsync(string? messageId, string? body, CancellationToken cancellationToken)
    {
        using var activity = ForecastTelemetry.Activity.StartActivity("result.score");
        if (!ResultMessageParser.TryParse(body, out var message, out var error))
        {
            ForecastTelemetry.MessagesAbandoned.Add(1);
            activity?.SetTag("message.disposition", "abandon");
            return MessageHandling.Abandon(error);
        }

        activity?.SetTag("match.id", message.MatchId);
        var locked = await forecasts.ListByMatchAsync(message.MatchId, cancellationToken);
        var sameSport = locked.Where(forecast => forecast.Sport == message.Sport).ToList();
        if (!string.IsNullOrWhiteSpace(messageId)
            && sameSport.Count == 0
            && await scores.InboxContainsAsync(messageId, cancellationToken))
        {
            ForecastTelemetry.ResultsDuplicate.Add(1);
            return MessageHandling.Complete("duplicate");
        }

        var models = (await registry.ListAsync(cancellationToken))
            .Where(model => model.Sport == message.Sport && model.Role != ModelRole.Retired)
            .ToList();
        var pending = new List<ForecastScore>();
        foreach (var forecast in sameSport)
        {
            foreach (var model in models)
            {
                if (await scores.HasScoreAsync(forecast.Id, model.Id, cancellationToken))
                {
                    continue;
                }

                var distribution = model.Id == forecast.ModelVersionId
                    ? forecast.Distribution
                    : predictor.Predict(model, forecast.Features);
                var scored = Scoring.Score(distribution, message.Outcome);
                if (scored is null)
                {
                    continue;
                }

                pending.Add(new ForecastScore(
                    Guid.NewGuid(),
                    forecast.Id,
                    forecast.MatchId,
                    forecast.Sport,
                    model.Id,
                    model.Name,
                    distribution,
                    message.Outcome,
                    scored.Value.Brier,
                    scored.Value.LogLoss,
                    scored.Value.Correct,
                    clock.UtcNow));
            }
        }

        var marketPending = new List<MarketScore>();
        foreach (var quote in await odds.ListByMatchAsync(message.MatchId, cancellationToken))
        {
            if (quote.Sport != message.Sport || await odds.HasMarketScoreAsync(quote.Id, cancellationToken))
            {
                continue;
            }

            var scored = Scoring.Score(quote.Implied, message.Outcome);
            if (scored is null)
            {
                continue;
            }

            marketPending.Add(new MarketScore(
                Guid.NewGuid(),
                quote.Id,
                quote.MatchId,
                quote.Sport,
                quote.Bookmaker,
                quote.StartsAt,
                quote.Implied,
                message.Outcome,
                scored.Value.Brier,
                scored.Value.LogLoss,
                scored.Value.Correct,
                clock.UtcNow));
        }

        var marketInserted = 0;
        foreach (var market in marketPending)
        {
            if (await odds.AddMarketScoreAsync(market, cancellationToken))
            {
                marketInserted += 1;
            }
        }

        var inserted = await scores.ApplyAsync(messageId, pending, cancellationToken) + marketInserted;
        if (inserted == 0)
        {
            ForecastTelemetry.ResultsDuplicate.Add(1);
            return MessageHandling.Complete(sameSport.Count == 0 ? "no-forecast" : "duplicate");
        }

        ForecastTelemetry.ResultsScored.Add(1);
        return MessageHandling.Complete($"scored:{inserted}");
    }
}

public sealed class PromotionService(IModelRegistry registry, IScoreStore scores, IClock clock, PromotionPolicy policy)
{
    public async Task<PromotionDecision> DecideAsync(Sport sport, CancellationToken cancellationToken)
    {
        using var activity = ForecastTelemetry.Activity.StartActivity("model.promote");
        activity?.SetTag("sport", sport.ToString());
        var champion = await registry.GetChampionAsync(sport, cancellationToken);
        var challenger = await registry.GetChallengerAsync(sport, cancellationToken);
        if (champion is null || challenger is null)
        {
            var missing = new PromotionDecision(
                Guid.NewGuid(),
                sport,
                champion?.Id ?? Guid.Empty,
                challenger?.Id ?? Guid.Empty,
                champion?.Name ?? "(none)",
                challenger?.Name ?? "(none)",
                0,
                double.NaN,
                double.NaN,
                double.NaN,
                double.NaN,
                policy.BrierMargin,
                policy.LogLossMargin,
                policy.MinimumSample,
                false,
                champion is null
                    ? "No champion is registered, so there is nothing to replace."
                    : "No challenger is registered.",
                clock.UtcNow);
            await registry.RecordDecisionAsync(missing, cancellationToken);
            ForecastTelemetry.PromotionsDecided.Add(1);
            return missing;
        }

        var pairs = await scores.PairedAsync(champion.Id, challenger.Id, cancellationToken);
        var decision = PromotionRules.Evaluate(champion, challenger, pairs, policy, clock.UtcNow);
        if (decision.Promoted)
        {
            await registry.PromoteAsync(champion.Id, challenger.Id, cancellationToken);
        }

        await registry.RecordDecisionAsync(decision, cancellationToken);
        ForecastTelemetry.PromotionsDecided.Add(1);
        activity?.SetTag("promoted", decision.Promoted);
        return decision;
    }
}

public sealed record ModelEvaluation(
    Guid ModelId,
    string ModelName,
    AggregateMetrics Metrics);

public sealed record EvaluationReport(
    Sport? Sport,
    int ForecastsScored,
    IReadOnlyList<ModelEvaluation> Models,
    IReadOnlyList<MarketComparison> Markets);

public sealed class EvaluationService(IScoreStore scores, IOddsStore odds)
{
    public async Task<EvaluationReport> BuildAsync(Sport? sport, CancellationToken cancellationToken)
    {
        var rows = await scores.ListAsync(sport, cancellationToken);
        var markets = await odds.ListScoresAsync(sport, cancellationToken);
        var models = rows
            .GroupBy(row => row.ModelVersionId)
            .Select(group => new ModelEvaluation(group.Key, group.First().ModelName, Scoring.Aggregate(group.ToList())))
            .OrderBy(model => model.ModelName, StringComparer.Ordinal)
            .ToList();
        return new EvaluationReport(sport, rows.Select(row => row.ForecastId).Distinct().Count(), models, OddsMath.Compare(rows, markets));
    }
}

public sealed class OddsService(IOddsStore store, IClock clock)
{
    public async Task<OddsLockResult> LockAsync(MarketQuote quote, CancellationToken cancellationToken)
    {
        using var activity = ForecastTelemetry.Activity.StartActivity("odds.lock");
        activity?.SetTag("match.id", quote.MatchId);
        if (string.IsNullOrWhiteSpace(quote.MatchId) || string.IsNullOrWhiteSpace(quote.Bookmaker) || string.IsNullOrWhiteSpace(quote.Source))
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, "Odds need a match id, a bookmaker and a source.");
        }

        var matchId = quote.MatchId.Trim();
        var bookmaker = quote.Bookmaker.Trim();
        var existing = await store.FindAsync(matchId, bookmaker, cancellationToken);
        if (existing is not null)
        {
            return new OddsLockResult(existing, true);
        }

        try
        {
            LockRulesOdds.EnsureBeforeStart(clock.UtcNow, quote.CapturedAt, quote.StartsAt);
        }
        catch (ForecastRejectedException)
        {
            ForecastTelemetry.ForecastsRejected.Add(1);
            throw;
        }

        var devig = OddsMath.Devig(quote.Sport, quote.Prices, quote.Method);
        var locked = new LockedOdds(
            Guid.NewGuid(),
            matchId,
            quote.Sport,
            bookmaker,
            quote.Source.Trim(),
            quote.CapturedAt,
            quote.StartsAt,
            clock.UtcNow,
            quote.Method,
            quote.Prices.ToList(),
            devig.Implied,
            devig.Overround);
        try
        {
            await store.AddAsync(locked, cancellationToken);
        }
        catch (OddsAlreadyExistsException)
        {
            var raced = await store.FindAsync(matchId, bookmaker, cancellationToken);
            if (raced is not null)
            {
                return new OddsLockResult(raced, true);
            }

            throw;
        }

        return new OddsLockResult(locked, false);
    }

    public async Task<OddsImportResult> ImportAsync(IReadOnlyList<MarketQuote> quotes, CancellationToken cancellationToken)
    {
        var locked = 0;
        var already = 0;
        var rejected = new List<string>();
        foreach (var quote in quotes)
        {
            try
            {
                var result = await LockAsync(quote, cancellationToken);
                if (result.AlreadyLocked)
                {
                    already += 1;
                }
                else
                {
                    locked += 1;
                }
            }
            catch (ForecastRejectedException exception)
            {
                rejected.Add($"{quote.MatchId}: {exception.Message}");
            }
        }

        return new OddsImportResult(locked, already, rejected);
    }
}
