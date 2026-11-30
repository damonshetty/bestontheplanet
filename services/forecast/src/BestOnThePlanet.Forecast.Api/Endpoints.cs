using BestOnThePlanet.Forecast.Core;

namespace BestOnThePlanet.Forecast.Api;

public static class Endpoints
{
    public static void MapForecastApi(this WebApplication app)
    {
        app.MapPost("/forecasts", async (ForecastBody body, ForecastService forecasts, CancellationToken cancellationToken) =>
        {
            try
            {
                var result = await forecasts.LockAsync(body.ToRequest(), cancellationToken);
                return Results.Json(ToResponse(result.Forecast, result.AlreadyLocked, null, null), statusCode: result.AlreadyLocked ? StatusCodes.Status200OK : StatusCodes.Status201Created);
            }
            catch (ForecastRejectedException exception)
            {
                var status = exception.Reason == ForecastRejection.AfterStart ? StatusCodes.Status409Conflict : StatusCodes.Status400BadRequest;
                return Results.Json(new { error = exception.Message, reason = exception.Reason.ToString() }, statusCode: status);
            }
        });

        app.MapGet("/forecasts/{id:guid}", async (Guid id, IForecastStore store, IScoreStore scores, IOddsStore odds, CancellationToken cancellationToken) =>
        {
            var forecast = await store.GetAsync(id, cancellationToken);
            if (forecast is null)
            {
                return Results.NotFound(new { error = "No forecast with that id." });
            }

            var score = (await scores.ListForForecastAsync(id, cancellationToken))
                .FirstOrDefault(row => row.ModelVersionId == forecast.ModelVersionId);
            var market = (await odds.ListScoresAsync(forecast.Sport, cancellationToken))
                .Where(row => row.MatchId == forecast.MatchId)
                .OrderBy(row => row.Bookmaker, StringComparer.Ordinal)
                .FirstOrDefault();
            return Results.Ok(ToResponse(forecast, alreadyLocked: true, score, market));
        });

        app.MapGet("/models", async (IModelRegistry registry, CancellationToken cancellationToken) =>
        {
            var models = await registry.ListAsync(cancellationToken);
            var decisions = await registry.ListDecisionsAsync(null, cancellationToken);
            return Results.Ok(new
            {
                models = models.Select(model => new
                {
                    id = model.Id,
                    sport = model.Sport.ToString().ToLowerInvariant(),
                    name = model.Name,
                    version = model.Version,
                    kind = model.Kind.ToString().ToLowerInvariant(),
                    role = model.Role.ToString().ToLowerInvariant(),
                    createdAt = model.CreatedAt,
                }),
                decisions = decisions.Select(Decision),
            });
        });

        app.MapPost("/models/promotions", async (string sport, PromotionService promotions, CancellationToken cancellationToken) =>
        {
            if (!TrySport(sport, out var parsed))
            {
                return Results.BadRequest(new { error = "sport must be chess or cricket." });
            }

            var decision = await promotions.DecideAsync(parsed, cancellationToken);
            return Results.Ok(Decision(decision));
        });

        app.MapGet("/evaluation", async (string? sport, EvaluationService evaluation, CancellationToken cancellationToken) =>
        {
            Sport? parsed = null;
            if (!string.IsNullOrWhiteSpace(sport))
            {
                if (!TrySport(sport, out var value))
                {
                    return Results.BadRequest(new { error = "sport must be chess or cricket." });
                }

                parsed = value;
            }

            var report = await evaluation.BuildAsync(parsed, cancellationToken);
            return Results.Ok(new
            {
                sport = report.Sport?.ToString().ToLowerInvariant(),
                forecastsScored = report.ForecastsScored,
                models = report.Models.Select(model => new
                {
                    modelId = model.ModelId,
                    modelName = model.ModelName,
                    counted = model.Metrics.Counted,
                    accuracy = model.Metrics.Accuracy,
                    brier = model.Metrics.Brier,
                    logLoss = model.Metrics.LogLoss,
                    calibration = Calibration(model.Metrics),
                }),
                markets = report.Markets.Select(Market),
            });
        });

        app.MapPost("/odds", async (OddsBody body, OddsService odds, CancellationToken cancellationToken) =>
        {
            try
            {
                var result = await odds.LockAsync(body.ToQuote(), cancellationToken);
                return Results.Json(OddsResponse(result.Odds, result.AlreadyLocked), statusCode: result.AlreadyLocked ? StatusCodes.Status200OK : StatusCodes.Status201Created);
            }
            catch (ForecastRejectedException exception)
            {
                var status = exception.Reason == ForecastRejection.AfterStart ? StatusCodes.Status409Conflict : StatusCodes.Status400BadRequest;
                return Results.Json(new { error = exception.Message, reason = exception.Reason.ToString() }, statusCode: status);
            }
        });

        app.MapPost("/odds/import", async (OddsImportBody body, OddsService odds, CancellationToken cancellationToken) =>
        {
            try
            {
                var quotes = body.Rows?.Select(row => row.ToQuote()).ToList() ?? [];
                var result = await odds.ImportAsync(quotes, cancellationToken);
                return Results.Ok(new { locked = result.Locked, alreadyLocked = result.AlreadyLocked, rejected = result.Rejected });
            }
            catch (ForecastRejectedException exception)
            {
                return Results.BadRequest(new { error = exception.Message });
            }
        });

        app.MapGet("/odds", async (string matchId, IOddsStore store, CancellationToken cancellationToken) =>
        {
            var rows = await store.ListByMatchAsync(matchId, cancellationToken);
            return Results.Ok(rows.Select(row => OddsResponse(row, alreadyLocked: true)));
        });

        app.MapMethods("/forecasts/{id:guid}", ["PUT", "PATCH", "DELETE"], () =>
            Results.Json(
                new { error = "A locked forecast cannot be changed." },
                statusCode: StatusCodes.Status405MethodNotAllowed));
    }

    private static object ToResponse(LockedForecast forecast, bool alreadyLocked, ForecastScore? score, MarketScore? market) => new
    {
        id = forecast.Id,
        matchId = forecast.MatchId,
        sport = forecast.Sport.ToString().ToLowerInvariant(),
        startsAt = forecast.StartsAt,
        lockedAt = forecast.LockedAt,
        modelVersionId = forecast.ModelVersionId,
        alreadyLocked,
        outcomes = forecast.Distribution.Outcomes.Select(outcome => new { id = outcome.Id, probability = outcome.Probability }),
        disclaimer = PublicCopy.Disclaimer,
        disclaimerUrl = PublicCopy.DisclaimerUrl,
        features = new
        {
            sideA = Side(forecast.Features.SideA),
            sideB = Side(forecast.Features.SideB),
            home = forecast.Features.Home.ToString(),
            colour = forecast.Features.Colour.ToString(),
        },
        score = score is null
            ? null
            : new { score.Brier, score.LogLoss, score.Correct, actual = score.Actual.ToString(), scoredAt = score.ScoredAt },
        marketScore = market is null
            ? null
            : new { market.Bookmaker, market.Brier, market.LogLoss, market.Correct, actual = market.Actual.ToString(), scoredAt = market.ScoredAt },
    };

    private static object OddsResponse(LockedOdds odds, bool alreadyLocked) => new
    {
        id = odds.Id,
        matchId = odds.MatchId,
        sport = odds.Sport.ToString().ToLowerInvariant(),
        bookmaker = odds.Bookmaker,
        source = odds.Source,
        capturedAt = odds.CapturedAt,
        startsAt = odds.StartsAt,
        lockedAt = odds.LockedAt,
        method = odds.Method.ToString().ToLowerInvariant(),
        overround = odds.Overround,
        alreadyLocked,
        prices = odds.Prices.Select(price => new { id = price.OutcomeId, decimalOdds = price.DecimalOdds }),
        implied = odds.Implied.Outcomes.Select(outcome => new { id = outcome.Id, probability = outcome.Probability }),
    };

    private static object Market(MarketComparison comparison) => new
    {
        sport = comparison.Sport.ToString().ToLowerInvariant(),
        modelName = comparison.ModelName,
        bookmaker = comparison.Bookmaker,
        sampleSize = comparison.SampleSize,
        modelBrier = comparison.ModelBrier,
        marketBrier = comparison.MarketBrier,
        brierDifference = comparison.BrierDifference.Mean,
        brierLow = comparison.BrierDifference.Low,
        brierHigh = comparison.BrierDifference.High,
        modelLogLoss = comparison.ModelLogLoss,
        marketLogLoss = comparison.MarketLogLoss,
        logLossDifference = comparison.LogLossDifference.Mean,
        logLossLow = comparison.LogLossDifference.Low,
        logLossHigh = comparison.LogLossDifference.High,
        note = comparison.Note,
        calibration = new
        {
            model = Calibration(comparison.ModelCalibration),
            market = Calibration(comparison.MarketCalibration),
        },
        rolling = comparison.Rolling.Select(point => new
        {
            through = point.Through,
            count = point.Count,
            modelBrier = point.ModelBrier,
            marketBrier = point.MarketBrier,
            brierDifference = point.BrierDifference,
            logLossDifference = point.LogLossDifference,
        }),
    };

    private static object Calibration(AggregateMetrics metrics) => metrics.Calibration.Select(bucket => new
    {
        bucket.Label,
        bucket.Lower,
        bucket.Upper,
        bucket.Count,
        bucket.MeanPredicted,
        bucket.Observed,
    });

    private static object Side(SideState side) => new
    {
        side.Id,
        side.Rating,
        side.Rd,
        side.Sigma,
        side.Form,
    };

    private static object Decision(PromotionDecision decision) => new
    {
        id = decision.Id,
        sport = decision.Sport.ToString().ToLowerInvariant(),
        championId = decision.ChampionId,
        challengerId = decision.ChallengerId,
        championName = decision.ChampionName,
        challengerName = decision.ChallengerName,
        sampleSize = decision.SampleSize,
        championBrier = Finite(decision.ChampionBrier),
        challengerBrier = Finite(decision.ChallengerBrier),
        championLogLoss = Finite(decision.ChampionLogLoss),
        challengerLogLoss = Finite(decision.ChallengerLogLoss),
        brierMargin = decision.BrierMargin,
        logLossMargin = decision.LogLossMargin,
        minimumSample = decision.MinimumSample,
        promoted = decision.Promoted,
        reason = decision.Reason,
        decidedAt = decision.DecidedAt,
    };

    private static double? Finite(double value) => double.IsFinite(value) ? value : null;

    private static bool TrySport(string? value, out Sport sport)
    {
        if (string.Equals(value, "chess", StringComparison.OrdinalIgnoreCase))
        {
            sport = Sport.Chess;
            return true;
        }

        if (string.Equals(value, "cricket", StringComparison.OrdinalIgnoreCase))
        {
            sport = Sport.Cricket;
            return true;
        }

        sport = default;
        return false;
    }
}

public sealed class ForecastBody
{
    public string? MatchId { get; set; }

    public string? Sport { get; set; }

    public DateTimeOffset StartsAt { get; set; }

    public SideBody? SideA { get; set; }

    public SideBody? SideB { get; set; }

    public string? SideAId { get; set; }

    public string? SideBId { get; set; }

    public string? Home { get; set; }

    public string? White { get; set; }

    public ForecastRequest ToRequest()
    {
        if (!TrySport(Sport, out var sport))
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, "sport must be chess or cricket.");
        }

        return new ForecastRequest(
            MatchId ?? "",
            sport,
            StartsAt,
            SideA?.ToState(),
            SideB?.ToState(),
            SideAId ?? SideA?.Id,
            SideBId ?? SideB?.Id,
            HomeOf(Home),
            WhiteOf(White));
    }

    private static bool TrySport(string? value, out Core.Sport sport)
    {
        if (string.Equals(value, "cricket", StringComparison.OrdinalIgnoreCase))
        {
            sport = Core.Sport.Cricket;
            return true;
        }

        if (string.Equals(value, "chess", StringComparison.OrdinalIgnoreCase))
        {
            sport = Core.Sport.Chess;
            return true;
        }

        sport = default;
        return false;
    }

    private static HomeAdvantage HomeOf(string? value) => value?.ToLowerInvariant() switch
    {
        "side_a" or "a" or "home_a" => HomeAdvantage.SideA,
        "side_b" or "b" or "home_b" => HomeAdvantage.SideB,
        _ => HomeAdvantage.Neutral,
    };

    private static PieceColour WhiteOf(string? value) => value?.ToLowerInvariant() switch
    {
        "side_a" or "a" or "white" => PieceColour.SideAWhite,
        "side_b" or "b" or "black" => PieceColour.SideBWhite,
        _ => PieceColour.NotApplicable,
    };
}

public sealed class SideBody
{
    public string? Id { get; set; }

    public double? Rating { get; set; }

    public double? Rd { get; set; }

    public double? Sigma { get; set; }

    public double? Form { get; set; }

    public SideState? ToState()
    {
        if (Rating is null)
        {
            return null;
        }

        return new SideState(Id ?? "", Rating.Value, Rd ?? 350, Sigma ?? 0.06, Form ?? 0.5);
    }
}

public sealed class OddsImportBody
{
    public List<OddsBody>? Rows { get; set; }
}

public sealed class OddsBody
{
    public string? MatchId { get; set; }

    public string? Sport { get; set; }

    public string? Bookmaker { get; set; }

    public string? Source { get; set; }

    public DateTimeOffset CapturedAt { get; set; }

    public DateTimeOffset StartsAt { get; set; }

    public string? Method { get; set; }

    public List<OddsPriceBody>? Outcomes { get; set; }

    public MarketQuote ToQuote()
    {
        if (!string.Equals(Sport, "cricket", StringComparison.OrdinalIgnoreCase) && !string.Equals(Sport, "chess", StringComparison.OrdinalIgnoreCase))
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, "sport must be chess or cricket.");
        }

        var sport = string.Equals(Sport, "cricket", StringComparison.OrdinalIgnoreCase) ? Core.Sport.Cricket : Core.Sport.Chess;
        var method = string.Equals(Method, "shin", StringComparison.OrdinalIgnoreCase) ? OddsRemoval.Shin : OddsRemoval.Proportional;
        return new MarketQuote(
            MatchId ?? "",
            sport,
            Bookmaker ?? "",
            Source ?? "",
            CapturedAt,
            StartsAt,
            method,
            (Outcomes ?? []).Select(outcome => new QuotedPrice(outcome.Id ?? "", outcome.DecimalOdds)).ToList());
    }
}

public sealed class OddsPriceBody
{
    public string? Id { get; set; }

    public double DecimalOdds { get; set; }
}
