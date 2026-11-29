using Microsoft.EntityFrameworkCore;

namespace BestOnThePlanet.Forecast.Infrastructure.Persistence;

public sealed class ForecastDbContext(DbContextOptions<ForecastDbContext> options) : DbContext(options)
{
    public const string Schema = "forecast_svc";

    public DbSet<ModelVersionEntity> ModelVersions => Set<ModelVersionEntity>();

    public DbSet<ForecastEntity> Forecasts => Set<ForecastEntity>();

    public DbSet<ForecastScoreEntity> Scores => Set<ForecastScoreEntity>();

    public DbSet<PromotionDecisionEntity> PromotionDecisions => Set<PromotionDecisionEntity>();

    public DbSet<InboxEntity> Inbox => Set<InboxEntity>();

    public DbSet<LockedOddsEntity> Odds => Set<LockedOddsEntity>();

    public DbSet<MarketScoreEntity> MarketScores => Set<MarketScoreEntity>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema(Schema);

        modelBuilder.Entity<ModelVersionEntity>(entity =>
        {
            entity.ToTable("model_versions");
            entity.HasKey(model => model.Id);
            entity.Property(model => model.Sport).HasMaxLength(16).IsRequired();
            entity.Property(model => model.Name).HasMaxLength(80).IsRequired();
            entity.Property(model => model.Version).HasMaxLength(40).IsRequired();
            entity.Property(model => model.Kind).HasMaxLength(24).IsRequired();
            entity.Property(model => model.Role).HasMaxLength(24).IsRequired();
            entity.Property(model => model.ArtifactPath).HasMaxLength(400);
            entity.HasIndex(model => new { model.Sport, model.Name, model.Version }).IsUnique();
            entity.HasIndex(model => model.Sport, "ux_model_versions_one_champion")
                .IsUnique()
                .HasFilter("\"Role\" = 'champion'");
            entity.HasIndex(model => model.Sport, "ux_model_versions_one_challenger")
                .IsUnique()
                .HasFilter("\"Role\" = 'challenger'");
        });

        modelBuilder.Entity<ForecastEntity>(entity =>
        {
            entity.ToTable("forecasts");
            entity.HasKey(forecast => forecast.Id);
            entity.Property(forecast => forecast.MatchId).HasMaxLength(120).IsRequired();
            entity.Property(forecast => forecast.Sport).HasMaxLength(16).IsRequired();
            entity.Property(forecast => forecast.FeaturesJson).HasColumnType("jsonb").IsRequired();
            entity.Property(forecast => forecast.ProbabilitiesJson).HasColumnType("jsonb").IsRequired();
            entity.HasIndex(forecast => new { forecast.MatchId, forecast.ModelVersionId }).IsUnique();
            entity.HasIndex(forecast => forecast.MatchId);
            entity.HasOne(forecast => forecast.ModelVersion)
                .WithMany()
                .HasForeignKey(forecast => forecast.ModelVersionId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<ForecastScoreEntity>(entity =>
        {
            entity.ToTable("forecast_scores");
            entity.HasKey(score => score.Id);
            entity.Property(score => score.MatchId).HasMaxLength(120).IsRequired();
            entity.Property(score => score.Sport).HasMaxLength(16).IsRequired();
            entity.Property(score => score.ModelName).HasMaxLength(80).IsRequired();
            entity.Property(score => score.Actual).HasMaxLength(16).IsRequired();
            entity.Property(score => score.ProbabilitiesJson).HasColumnType("jsonb").IsRequired();
            entity.HasIndex(score => new { score.ForecastId, score.ModelVersionId }).IsUnique();
            entity.HasOne<ForecastEntity>()
                .WithMany()
                .HasForeignKey(score => score.ForecastId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<PromotionDecisionEntity>(entity =>
        {
            entity.ToTable("promotion_decisions");
            entity.HasKey(decision => decision.Id);
            entity.Property(decision => decision.Sport).HasMaxLength(16).IsRequired();
            entity.Property(decision => decision.ChampionName).HasMaxLength(80).IsRequired();
            entity.Property(decision => decision.ChallengerName).HasMaxLength(80).IsRequired();
            entity.Property(decision => decision.Reason).HasMaxLength(400).IsRequired();
            entity.HasIndex(decision => new { decision.Sport, decision.DecidedAt });
        });

        modelBuilder.Entity<InboxEntity>(entity =>
        {
            entity.ToTable("inbox");
            entity.HasKey(message => message.MessageId);
            entity.Property(message => message.MessageId).HasMaxLength(180);
        });

        modelBuilder.Entity<LockedOddsEntity>(entity =>
        {
            entity.ToTable("locked_odds");
            entity.HasKey(odds => odds.Id);
            entity.Property(odds => odds.MatchId).HasMaxLength(120).IsRequired();
            entity.Property(odds => odds.Sport).HasMaxLength(16).IsRequired();
            entity.Property(odds => odds.Bookmaker).HasMaxLength(80).IsRequired();
            entity.Property(odds => odds.Source).HasMaxLength(200).IsRequired();
            entity.Property(odds => odds.Method).HasMaxLength(24).IsRequired();
            entity.Property(odds => odds.PricesJson).HasColumnType("jsonb").IsRequired();
            entity.Property(odds => odds.ImpliedJson).HasColumnType("jsonb").IsRequired();
            entity.HasIndex(odds => new { odds.MatchId, odds.Bookmaker }).IsUnique();
        });

        modelBuilder.Entity<MarketScoreEntity>(entity =>
        {
            entity.ToTable("market_scores");
            entity.HasKey(score => score.Id);
            entity.Property(score => score.MatchId).HasMaxLength(120).IsRequired();
            entity.Property(score => score.Sport).HasMaxLength(16).IsRequired();
            entity.Property(score => score.Bookmaker).HasMaxLength(80).IsRequired();
            entity.Property(score => score.Actual).HasMaxLength(16).IsRequired();
            entity.Property(score => score.ProbabilitiesJson).HasColumnType("jsonb").IsRequired();
            entity.HasIndex(score => score.OddsId).IsUnique();
        });
    }
}

public sealed class ForecastDbContextFactory : Microsoft.EntityFrameworkCore.Design.IDesignTimeDbContextFactory<ForecastDbContext>
{
    public ForecastDbContext CreateDbContext(string[] args)
    {
        var connection = Environment.GetEnvironmentVariable("FORECAST_DATABASE_URL")
            ?? "Host=localhost;Port=5433;Database=forecast;Username=forecast;Password=forecast";
        var options = new DbContextOptionsBuilder<ForecastDbContext>()
            .UseNpgsql(connection, npgsql => npgsql.MigrationsHistoryTable("__ef_migrations", ForecastDbContext.Schema))
            .Options;
        return new ForecastDbContext(options);
    }
}
