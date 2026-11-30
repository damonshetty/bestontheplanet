using Azure.Monitor.OpenTelemetry.AspNetCore;
using BestOnThePlanet.Forecast.Core;
using BestOnThePlanet.Forecast.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using System.Diagnostics;
using OpenTelemetry;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

namespace BestOnThePlanet.Forecast.Infrastructure;

public sealed class PromotionOptions
{
    public const string Section = "Promotion";

    public int MinimumSample { get; set; } = 30;

    public double BrierMargin { get; set; } = 0.005;

    public double LogLossMargin { get; set; } = 0.01;
}

public sealed class BootstrapGate
{
    private readonly TaskCompletionSource _ready = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public Task Ready => _ready.Task;

    public void Release() => _ready.TrySetResult();

    public void Fail(Exception exception) => _ready.TrySetException(exception);
}

public static class ForecastHost
{
    public static void AddForecastTelemetry(this IHostApplicationBuilder builder, string serviceName)
    {
        var telemetry = builder.Services.AddOpenTelemetry()
            .ConfigureResource(resource => resource.AddService(serviceName, serviceVersion: "0.1.0"))
            .WithTracing(tracing => tracing
                .AddSource(ForecastTelemetry.ActivitySourceName)
                .AddAspNetCoreInstrumentation()
                .AddHttpClientInstrumentation()
                .AddProcessor(new DropUserAgentProcessor()))
            .WithMetrics(metrics => metrics
                .AddMeter(ForecastTelemetry.MeterName)
                .AddAspNetCoreInstrumentation()
                .AddRuntimeInstrumentation());

        var appInsights = First(
            builder.Configuration["APPLICATIONINSIGHTS_CONNECTION_STRING"],
            Environment.GetEnvironmentVariable("APPLICATIONINSIGHTS_CONNECTION_STRING"));
        if (!string.IsNullOrWhiteSpace(appInsights))
        {
            telemetry.UseAzureMonitor(options => options.ConnectionString = appInsights);
            return;
        }

        var otlp = First(
            builder.Configuration["OTEL_EXPORTER_OTLP_ENDPOINT"],
            Environment.GetEnvironmentVariable("OTEL_EXPORTER_OTLP_ENDPOINT"));
        if (!string.IsNullOrWhiteSpace(otlp))
        {
            telemetry.WithTracing(tracing => tracing.AddOtlpExporter());
            telemetry.WithMetrics(metrics => metrics.AddOtlpExporter());
        }
    }

    public static void AddForecastServices(this IHostApplicationBuilder builder)
    {
        var configuration = builder.Configuration;
        builder.Services.Configure<PromotionOptions>(configuration.GetSection(PromotionOptions.Section));
        var connection = First(
            Environment.GetEnvironmentVariable("FORECAST_DATABASE_URL"),
            configuration["FORECAST_DATABASE_URL"],
            configuration.GetConnectionString("Forecast"))
            ?? "Host=localhost;Port=5433;Database=forecast;Username=forecast;Password=forecast";
        builder.Services.AddDbContext<ForecastDbContext>(options =>
            options.UseNpgsql(connection, npgsql => npgsql.MigrationsHistoryTable("__ef_migrations", ForecastDbContext.Schema)));

        builder.Services.AddScoped<IForecastStore, EfForecastStore>();
        builder.Services.AddScoped<IModelRegistry, EfModelRegistry>();
        builder.Services.AddScoped<IScoreStore, EfScoreStore>();
        builder.Services.AddScoped<IOddsStore, EfOddsStore>();
        builder.Services.AddSingleton<IPredictor, RoutingPredictor>();
        builder.Services.AddSingleton<IModelTrainer, MlNetTrainer>();
        builder.Services.AddSingleton<IMatchCatalog>(_ => new JsonMatchCatalog(configuration["History:Path"] ?? "fixtures/history.json"));
        builder.Services.AddSingleton<IRatingSource>(_ => BuildRatings(configuration));
        builder.Services.AddSingleton<BootstrapGate>();
        builder.Services.AddScoped(sp =>
        {
            var options = sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<PromotionOptions>>().Value;
            return new PromotionPolicy(options.MinimumSample, options.BrierMargin, options.LogLossMargin);
        });
        builder.Services.AddScoped<ForecastService>();
        builder.Services.AddScoped<ResultScoringService>();
        builder.Services.AddScoped<PromotionService>();
        builder.Services.AddScoped<EvaluationService>();
        builder.Services.AddScoped<OddsService>();
        builder.Services.AddScoped<ModelBootstrap>();
        builder.Services.AddHostedService<DatabaseInitialiser>();
    }

    public static void MapForecastHealth(this WebApplication app)
    {
        app.MapGet("/health/live", () => Results.Ok(new { status = "live", service = "forecast" }));
        app.MapGet("/health/ready", async (IHostEnvironment environment, ForecastDbContext db, CancellationToken cancellationToken) =>
        {
            if (environment.IsEnvironment("Testing"))
            {
                return Results.Ok(new { status = "ready", storage = "test" });
            }

            var connected = await db.Database.CanConnectAsync(cancellationToken);
            return connected
                ? Results.Ok(new { status = "ready" })
                : Results.Json(new { status = "not-ready" }, statusCode: StatusCodes.Status503ServiceUnavailable);
        });
    }

    private static IRatingSource BuildRatings(IConfiguration configuration)
    {
        var sources = new List<IRatingSource>
        {
            new JsonRatingSource(configuration["Ratings:Path"] ?? "fixtures/ratings.json"),
        };
        var payload = First(
            Environment.GetEnvironmentVariable("RATINGS_DATABASE_URL"),
            configuration["Payload:RatingsConnectionString"]);
        if (!string.IsNullOrWhiteSpace(payload))
        {
            sources.Insert(0, new PayloadRatingSource(payload));
        }

        return new ChainedRatingSource(sources);
    }

    private static string? First(params string?[] values) =>
        values.FirstOrDefault(value => !string.IsNullOrWhiteSpace(value));
}

public sealed class DatabaseInitialiser(
    IServiceProvider services,
    IHostEnvironment environment,
    BootstrapGate gate,
    ILogger<DatabaseInitialiser> logger) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        if (environment.IsEnvironment("Testing"))
        {
            gate.Release();
            return;
        }

        for (var attempt = 1; attempt <= 8; attempt++)
        {
            try
            {
                using var scope = services.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<ForecastDbContext>();
                var connectionString = db.Database.GetConnectionString()
                    ?? throw new InvalidOperationException("The forecast database connection string is missing.");
                await using var connection = new Npgsql.NpgsqlConnection(connectionString);
                await connection.OpenAsync(cancellationToken);
                await using (var acquire = new Npgsql.NpgsqlCommand("SELECT pg_advisory_lock(8675309)", connection))
                {
                    await acquire.ExecuteScalarAsync(cancellationToken);
                }

                try
                {
                    await db.Database.MigrateAsync(cancellationToken);
                    await scope.ServiceProvider.GetRequiredService<ModelBootstrap>().SeedAsync(cancellationToken);
                }
                finally
                {
                    await using var release = new Npgsql.NpgsqlCommand("SELECT pg_advisory_unlock(8675309)", connection);
                    await release.ExecuteScalarAsync(CancellationToken.None);
                }

                gate.Release();
                return;
            }
            catch (Exception exception) when (attempt < 8 && IsTransient(exception))
            {
                logger.LogWarning(exception, "Forecast storage is not ready (attempt {Attempt}).", attempt);
                await Task.Delay(TimeSpan.FromSeconds(2), cancellationToken);
            }
            catch (Exception exception)
            {
                logger.LogError(exception, "Forecast storage failed to start.");
                gate.Fail(exception);
                throw;
            }
        }
    }

    private static bool IsTransient(Exception exception)
    {
        for (Exception? current = exception; current is not null; current = current.InnerException)
        {
            if (current is TimeoutException or System.Net.Sockets.SocketException)
            {
                return true;
            }

            if (current is Npgsql.NpgsqlException npgsql && npgsql.IsTransient)
            {
                return true;
            }
        }

        return false;
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}

public sealed class ModelBootstrap(
    ForecastDbContext db,
    IModelTrainer trainer,
    IMatchCatalog catalog,
    IConfiguration configuration,
    ILogger<ModelBootstrap> logger)
{
    public async Task SeedAsync(CancellationToken cancellationToken)
    {
        await SeedSportAsync(Sport.Chess, cancellationToken);
        await SeedSportAsync(Sport.Cricket, cancellationToken);
    }

    private async Task SeedSportAsync(Sport sport, CancellationToken cancellationToken)
    {
        var sportName = sport.ToString().ToLowerInvariant();
        var baseline = await db.ModelVersions
            .SingleOrDefaultAsync(model => model.Sport == sportName && model.Name == "baseline-glicko2", cancellationToken);
        if (baseline is null)
        {
            db.ModelVersions.Add(new ModelVersionEntity
            {
                Id = Guid.NewGuid(),
                Sport = sportName,
                Name = "baseline-glicko2",
                Version = "1.0.0",
                Kind = "baseline",
                Role = "champion",
                CreatedAt = DateTimeOffset.UtcNow,
            });
            try
            {
                await db.SaveChangesAsync(cancellationToken);
            }
            catch (Microsoft.EntityFrameworkCore.DbUpdateException exception) when (Persistence.Names.IsUnique(exception))
            {
                db.ChangeTracker.Clear();
            }
        }

        var directory = ForecastPaths.Resolve(configuration["Models:Directory"] ?? "artifacts");
        Directory.CreateDirectory(directory);
        var artifact = Path.Combine(directory, $"mlnet-sdca-{sportName}-0.1.0.zip");
        var history = await catalog.LoadAsync(cancellationToken);
        if (!File.Exists(artifact))
        {
            try
            {
                trainer.Train(sport, history).Save(artifact);
            }
            catch (InsufficientTrainingDataException exception)
            {
                logger.LogWarning(exception, "No ML.NET challenger for {Sport}.", sportName);
                return;
            }
        }

        var challenger = await db.ModelVersions
            .SingleOrDefaultAsync(model => model.Sport == sportName && model.Name == MlNetTrainer.ModelName, cancellationToken);
        if (challenger is null)
        {
            db.ModelVersions.Add(new ModelVersionEntity
            {
                Id = Guid.NewGuid(),
                Sport = sportName,
                Name = MlNetTrainer.ModelName,
                Version = "0.1.0",
                Kind = "mlnet",
                Role = "challenger",
                ArtifactPath = artifact,
                CreatedAt = DateTimeOffset.UtcNow,
            });
            try
            {
                await db.SaveChangesAsync(cancellationToken);
            }
            catch (Microsoft.EntityFrameworkCore.DbUpdateException exception) when (Persistence.Names.IsUnique(exception))
            {
                db.ChangeTracker.Clear();
            }
        }
        else if (challenger.ArtifactPath != artifact)
        {
            challenger.ArtifactPath = artifact;
            await db.SaveChangesAsync(cancellationToken);
        }
    }
}

file sealed class DropUserAgentProcessor : BaseProcessor<Activity>
{
    public override void OnEnd(Activity data) => data.SetTag("user_agent.original", null);
}
