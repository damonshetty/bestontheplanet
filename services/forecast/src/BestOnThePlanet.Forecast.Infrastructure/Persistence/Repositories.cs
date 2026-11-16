using System.Text.Json;
using System.Text.Json.Serialization;
using BestOnThePlanet.Forecast.Core;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace BestOnThePlanet.Forecast.Infrastructure.Persistence;

internal static class StoredJson
{
    public static readonly JsonSerializerOptions Options = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    public static string Write<T>(T value) => JsonSerializer.Serialize(value, Options);

    public static T Read<T>(string json) =>
        JsonSerializer.Deserialize<T>(json, Options) ?? throw new InvalidOperationException("Stored JSON was empty.");
}

internal static class Names
{
    public static string Sport(Sport sport) => sport.ToString().ToLowerInvariant();

    public static string Kind(ModelKind kind) => kind == ModelKind.Baseline ? "baseline" : "mlnet";

    public static string Role(ModelRole role) => role.ToString().ToLowerInvariant();

    public static Sport ParseSport(string value) =>
        value.Equals("cricket", StringComparison.OrdinalIgnoreCase) ? Core.Sport.Cricket : Core.Sport.Chess;

    public static ModelKind ParseKind(string value) =>
        value.Equals("baseline", StringComparison.OrdinalIgnoreCase) ? ModelKind.Baseline : ModelKind.MlNet;

    public static ModelRole ParseRole(string value) => value.ToLowerInvariant() switch
    {
        "champion" => ModelRole.Champion,
        "challenger" => ModelRole.Challenger,
        _ => ModelRole.Retired,
    };

    public static string Outcome(MatchOutcome outcome) => outcome switch
    {
        MatchOutcome.SideA => "side_a",
        MatchOutcome.Draw => "draw",
        _ => "side_b",
    };

    public static MatchOutcome ParseOutcome(string value) => value switch
    {
        "side_a" => MatchOutcome.SideA,
        "draw" => MatchOutcome.Draw,
        _ => MatchOutcome.SideB,
    };

    public static bool IsUnique(DbUpdateException exception) =>
        exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };
}

public sealed class EfForecastStore(ForecastDbContext db) : IForecastStore
{
    public async Task<LockedForecast?> GetAsync(Guid id, CancellationToken cancellationToken)
    {
        var entity = await db.Forecasts.AsNoTracking().FirstOrDefaultAsync(forecast => forecast.Id == id, cancellationToken);
        return entity is null ? null : Map(entity);
    }

    public async Task<LockedForecast?> FindByMatchAndModelAsync(string matchId, Guid modelId, CancellationToken cancellationToken)
    {
        var entity = await db.Forecasts.AsNoTracking()
            .FirstOrDefaultAsync(forecast => forecast.MatchId == matchId && forecast.ModelVersionId == modelId, cancellationToken);
        return entity is null ? null : Map(entity);
    }

    public async Task<IReadOnlyList<LockedForecast>> ListByMatchAsync(string matchId, CancellationToken cancellationToken)
    {
        var entities = await db.Forecasts.AsNoTracking()
            .Where(forecast => forecast.MatchId == matchId)
            .ToListAsync(cancellationToken);
        return entities.Select(Map).ToList();
    }

    public async Task AddAsync(LockedForecast forecast, CancellationToken cancellationToken)
    {
        db.Forecasts.Add(new ForecastEntity
        {
            Id = forecast.Id,
            MatchId = forecast.MatchId,
            Sport = Names.Sport(forecast.Sport),
            StartsAt = forecast.StartsAt,
            LockedAt = forecast.LockedAt,
            ModelVersionId = forecast.ModelVersionId,
            FeaturesJson = StoredJson.Write(forecast.Features),
            ProbabilitiesJson = StoredJson.Write(forecast.Distribution),
        });
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (Names.IsUnique(exception))
        {
            db.ChangeTracker.Clear();
            throw new ForecastAlreadyExistsException();
        }
    }

    private static LockedForecast Map(ForecastEntity entity) => new(
        entity.Id,
        entity.MatchId,
        Names.ParseSport(entity.Sport),
        entity.StartsAt,
        entity.LockedAt,
        entity.ModelVersionId,
        StoredJson.Read<MatchFeatures>(entity.FeaturesJson),
        StoredJson.Read<OutcomeDistribution>(entity.ProbabilitiesJson));
}

public sealed class EfModelRegistry(ForecastDbContext db) : IModelRegistry
{
    public async Task<IReadOnlyList<ModelVersion>> ListAsync(CancellationToken cancellationToken)
    {
        var entities = await db.ModelVersions.AsNoTracking().OrderBy(model => model.CreatedAt).ToListAsync(cancellationToken);
        return entities.Select(Map).ToList();
    }

    public async Task<ModelVersion?> GetAsync(Guid id, CancellationToken cancellationToken)
    {
        var entity = await db.ModelVersions.AsNoTracking().FirstOrDefaultAsync(model => model.Id == id, cancellationToken);
        return entity is null ? null : Map(entity);
    }

    public async Task<ModelVersion?> GetChampionAsync(Sport sport, CancellationToken cancellationToken) =>
        await OneRoleAsync(sport, "champion", cancellationToken);

    public async Task<ModelVersion?> GetChallengerAsync(Sport sport, CancellationToken cancellationToken) =>
        await OneRoleAsync(sport, "challenger", cancellationToken);

    public async Task AddAsync(ModelVersion version, CancellationToken cancellationToken)
    {
        db.ModelVersions.Add(new ModelVersionEntity
        {
            Id = version.Id,
            Sport = Names.Sport(version.Sport),
            Name = version.Name,
            Version = version.Version,
            Kind = Names.Kind(version.Kind),
            Role = Names.Role(version.Role),
            ArtifactPath = version.ArtifactPath,
            CreatedAt = version.CreatedAt,
        });
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task PromoteAsync(Guid championId, Guid challengerId, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var champion = await db.ModelVersions.SingleAsync(model => model.Id == championId, cancellationToken);
        var challenger = await db.ModelVersions.SingleAsync(model => model.Id == challengerId, cancellationToken);
        champion.Role = "retired";
        await db.SaveChangesAsync(cancellationToken);
        challenger.Role = "champion";
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    public async Task RecordDecisionAsync(PromotionDecision decision, CancellationToken cancellationToken)
    {
        db.PromotionDecisions.Add(new PromotionDecisionEntity
        {
            Id = decision.Id,
            Sport = Names.Sport(decision.Sport),
            ChampionId = decision.ChampionId,
            ChallengerId = decision.ChallengerId,
            ChampionName = decision.ChampionName,
            ChallengerName = decision.ChallengerName,
            SampleSize = decision.SampleSize,
            ChampionBrier = Finite(decision.ChampionBrier),
            ChallengerBrier = Finite(decision.ChallengerBrier),
            ChampionLogLoss = Finite(decision.ChampionLogLoss),
            ChallengerLogLoss = Finite(decision.ChallengerLogLoss),
            BrierMargin = decision.BrierMargin,
            LogLossMargin = decision.LogLossMargin,
            MinimumSample = decision.MinimumSample,
            Promoted = decision.Promoted,
            Reason = decision.Reason,
            DecidedAt = decision.DecidedAt,
        });
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<PromotionDecision>> ListDecisionsAsync(Sport? sport, CancellationToken cancellationToken)
    {
        var query = db.PromotionDecisions.AsNoTracking().AsQueryable();
        if (sport is not null)
        {
            var name = Names.Sport(sport.Value);
            query = query.Where(decision => decision.Sport == name);
        }

        var entities = await query.OrderBy(decision => decision.DecidedAt).ToListAsync(cancellationToken);
        return entities.Select(entity => new PromotionDecision(
            entity.Id,
            Names.ParseSport(entity.Sport),
            entity.ChampionId,
            entity.ChallengerId,
            entity.ChampionName,
            entity.ChallengerName,
            entity.SampleSize,
            entity.ChampionBrier,
            entity.ChallengerBrier,
            entity.ChampionLogLoss,
            entity.ChallengerLogLoss,
            entity.BrierMargin,
            entity.LogLossMargin,
            entity.MinimumSample,
            entity.Promoted,
            entity.Reason,
            entity.DecidedAt)).ToList();
    }

    private async Task<ModelVersion?> OneRoleAsync(Sport sport, string role, CancellationToken cancellationToken)
    {
        var name = Names.Sport(sport);
        var entity = await db.ModelVersions.AsNoTracking()
            .Where(model => model.Sport == name && model.Role == role)
            .OrderByDescending(model => model.CreatedAt)
            .FirstOrDefaultAsync(cancellationToken);
        return entity is null ? null : Map(entity);
    }

    private static ModelVersion Map(ModelVersionEntity entity) => new()
    {
        Id = entity.Id,
        Sport = Names.ParseSport(entity.Sport),
        Name = entity.Name,
        Version = entity.Version,
        Kind = Names.ParseKind(entity.Kind),
        Role = Names.ParseRole(entity.Role),
        ArtifactPath = entity.ArtifactPath,
        CreatedAt = entity.CreatedAt,
    };

    private static double Finite(double value) => double.IsFinite(value) ? value : 0;
}

public sealed class EfScoreStore(ForecastDbContext db) : IScoreStore
{
    public Task<bool> HasScoreAsync(Guid forecastId, Guid modelId, CancellationToken cancellationToken) =>
        db.Scores.AsNoTracking().AnyAsync(score => score.ForecastId == forecastId && score.ModelVersionId == modelId, cancellationToken);

    public async Task<int> ApplyAsync(string? messageId, IReadOnlyList<ForecastScore> scores, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var inserted = 0;
        foreach (var score in scores)
        {
            var exists = await db.Scores.AnyAsync(
                existing => existing.ForecastId == score.ForecastId && existing.ModelVersionId == score.ModelVersionId,
                cancellationToken);
            if (exists)
            {
                continue;
            }

            db.Scores.Add(new ForecastScoreEntity
            {
                Id = score.Id,
                ForecastId = score.ForecastId,
                MatchId = score.MatchId,
                Sport = Names.Sport(score.Sport),
                ModelVersionId = score.ModelVersionId,
                ModelName = score.ModelName,
                ProbabilitiesJson = StoredJson.Write(score.Distribution),
                Actual = Names.Outcome(score.Actual),
                Brier = score.Brier,
                LogLoss = score.LogLoss,
                Correct = score.Correct,
                ScoredAt = score.ScoredAt,
            });
            inserted += 1;
        }

        if (!string.IsNullOrWhiteSpace(messageId))
        {
            var known = await db.Inbox.AnyAsync(message => message.MessageId == messageId, cancellationToken);
            if (!known)
            {
                db.Inbox.Add(new InboxEntity { MessageId = messageId, ProcessedAt = DateTimeOffset.UtcNow });
            }
        }

        try
        {
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return inserted;
        }
        catch (DbUpdateException exception) when (Names.IsUnique(exception))
        {
            db.ChangeTracker.Clear();
            return 0;
        }
    }

    public Task<bool> InboxContainsAsync(string messageId, CancellationToken cancellationToken) =>
        db.Inbox.AsNoTracking().AnyAsync(message => message.MessageId == messageId, cancellationToken);

    public async Task<IReadOnlyList<ForecastScore>> ListAsync(Sport? sport, CancellationToken cancellationToken)
    {
        var query = db.Scores.AsNoTracking().AsQueryable();
        if (sport is not null)
        {
            var name = Names.Sport(sport.Value);
            query = query.Where(score => score.Sport == name);
        }

        var entities = await query.OrderBy(score => score.ScoredAt).ToListAsync(cancellationToken);
        return entities.Select(Map).ToList();
    }

    public async Task<IReadOnlyList<ForecastScore>> ListForForecastAsync(Guid forecastId, CancellationToken cancellationToken)
    {
        var entities = await db.Scores.AsNoTracking()
            .Where(score => score.ForecastId == forecastId)
            .ToListAsync(cancellationToken);
        return entities.Select(Map).ToList();
    }

    public async Task<IReadOnlyList<PairedScore>> PairedAsync(Guid championId, Guid challengerId, CancellationToken cancellationToken)
    {
        var rows = await db.Scores.AsNoTracking()
            .Where(score => score.ModelVersionId == championId || score.ModelVersionId == challengerId)
            .ToListAsync(cancellationToken);
        return rows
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
    }

    private static ForecastScore Map(ForecastScoreEntity entity) => new(
        entity.Id,
        entity.ForecastId,
        entity.MatchId,
        Names.ParseSport(entity.Sport),
        entity.ModelVersionId,
        entity.ModelName,
        StoredJson.Read<OutcomeDistribution>(entity.ProbabilitiesJson),
        Names.ParseOutcome(entity.Actual),
        entity.Brier,
        entity.LogLoss,
        entity.Correct,
        entity.ScoredAt);
}

public sealed class EfOddsStore(ForecastDbContext db) : IOddsStore
{
    public async Task<LockedOdds?> FindAsync(string matchId, string bookmaker, CancellationToken cancellationToken)
    {
        var entity = await db.Odds.AsNoTracking().FirstOrDefaultAsync(
            odds => odds.MatchId == matchId && odds.Bookmaker == bookmaker,
            cancellationToken);
        return entity is null ? null : Map(entity);
    }

    public async Task<IReadOnlyList<LockedOdds>> ListByMatchAsync(string matchId, CancellationToken cancellationToken)
    {
        var entities = await db.Odds.AsNoTracking().Where(odds => odds.MatchId == matchId).ToListAsync(cancellationToken);
        return entities.Select(Map).ToList();
    }

    public async Task AddAsync(LockedOdds odds, CancellationToken cancellationToken)
    {
        db.Odds.Add(new LockedOddsEntity
        {
            Id = odds.Id,
            MatchId = odds.MatchId,
            Sport = Names.Sport(odds.Sport),
            Bookmaker = odds.Bookmaker,
            Source = odds.Source,
            CapturedAt = odds.CapturedAt,
            StartsAt = odds.StartsAt,
            LockedAt = odds.LockedAt,
            Method = odds.Method.ToString().ToLowerInvariant(),
            PricesJson = StoredJson.Write(odds.Prices),
            ImpliedJson = StoredJson.Write(odds.Implied),
            Overround = odds.Overround,
        });
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (Names.IsUnique(exception))
        {
            db.ChangeTracker.Clear();
            throw new OddsAlreadyExistsException();
        }
    }

    public Task<bool> HasMarketScoreAsync(Guid oddsId, CancellationToken cancellationToken) =>
        db.MarketScores.AsNoTracking().AnyAsync(score => score.OddsId == oddsId, cancellationToken);

    public async Task<bool> AddMarketScoreAsync(MarketScore score, CancellationToken cancellationToken)
    {
        db.MarketScores.Add(new MarketScoreEntity
        {
            Id = score.Id,
            OddsId = score.OddsId,
            MatchId = score.MatchId,
            Sport = Names.Sport(score.Sport),
            Bookmaker = score.Bookmaker,
            StartsAt = score.StartsAt,
            ProbabilitiesJson = StoredJson.Write(score.Distribution),
            Actual = Names.Outcome(score.Actual),
            Brier = score.Brier,
            LogLoss = score.LogLoss,
            Correct = score.Correct,
            ScoredAt = score.ScoredAt,
        });
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return true;
        }
        catch (DbUpdateException exception) when (Names.IsUnique(exception))
        {
            db.ChangeTracker.Clear();
            return false;
        }
    }

    public async Task<IReadOnlyList<MarketScore>> ListScoresAsync(Sport? sport, CancellationToken cancellationToken)
    {
        var query = db.MarketScores.AsNoTracking().AsQueryable();
        if (sport is not null)
        {
            var name = Names.Sport(sport.Value);
            query = query.Where(score => score.Sport == name);
        }

        var entities = await query.OrderBy(score => score.StartsAt).ToListAsync(cancellationToken);
        return entities.Select(entity => new MarketScore(
            entity.Id,
            entity.OddsId,
            entity.MatchId,
            Names.ParseSport(entity.Sport),
            entity.Bookmaker,
            entity.StartsAt,
            StoredJson.Read<OutcomeDistribution>(entity.ProbabilitiesJson),
            Names.ParseOutcome(entity.Actual),
            entity.Brier,
            entity.LogLoss,
            entity.Correct,
            entity.ScoredAt)).ToList();
    }

    private static LockedOdds Map(LockedOddsEntity entity) => new(
        entity.Id,
        entity.MatchId,
        Names.ParseSport(entity.Sport),
        entity.Bookmaker,
        entity.Source,
        entity.CapturedAt,
        entity.StartsAt,
        entity.LockedAt,
        entity.Method.Equals("shin", StringComparison.OrdinalIgnoreCase) ? OddsRemoval.Shin : OddsRemoval.Proportional,
        StoredJson.Read<List<QuotedPrice>>(entity.PricesJson),
        StoredJson.Read<OutcomeDistribution>(entity.ImpliedJson),
        entity.Overround);
}
