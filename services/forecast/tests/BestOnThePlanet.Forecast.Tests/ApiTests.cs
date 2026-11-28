using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using BestOnThePlanet.Forecast.Api;
using BestOnThePlanet.Forecast.Core;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace BestOnThePlanet.Forecast.Tests;

public sealed class ForecastApiFactory : WebApplicationFactory<Program>
{
    public InMemoryForecastDatabase Database { get; } = new();

    public FixedClock Clock { get; } = new(new DateTimeOffset(2026, 11, 16, 12, 0, 0, TimeSpan.Zero));

    public ForecastApiFactory()
    {
        Database.SeedDefaults();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureServices(services =>
        {
            services.RemoveAll<IForecastStore>();
            services.RemoveAll<IModelRegistry>();
            services.RemoveAll<IScoreStore>();
            services.RemoveAll<IOddsStore>();
            services.RemoveAll<IMatchCatalog>();
            services.RemoveAll<IRatingSource>();
            services.RemoveAll<IPredictor>();
            services.RemoveAll<IClock>();
            services.RemoveAll<PromotionPolicy>();
            services.AddSingleton(Database);
            services.AddSingleton<IForecastStore>(sp => sp.GetRequiredService<InMemoryForecastDatabase>());
            services.AddSingleton<IModelRegistry>(sp => sp.GetRequiredService<InMemoryForecastDatabase>());
            services.AddSingleton<IScoreStore>(sp => sp.GetRequiredService<InMemoryForecastDatabase>());
            services.AddSingleton<IOddsStore>(sp => sp.GetRequiredService<InMemoryForecastDatabase>());
            services.AddSingleton<IMatchCatalog>(sp => sp.GetRequiredService<InMemoryForecastDatabase>());
            services.AddSingleton<IRatingSource>(sp => sp.GetRequiredService<InMemoryForecastDatabase>());
            services.AddSingleton<IPredictor>(new StubPredictor(OutcomeDistribution.FromLabelMap(Sport.Chess, new Dictionary<string, double>
            {
                ["side_a"] = 0.4,
                ["draw"] = 0.2,
                ["side_b"] = 0.4,
            })));
            services.AddSingleton<IClock>(Clock);
            services.AddSingleton(new PromotionPolicy(2, 0.005, 0.01));
        });
    }
}

public sealed class ApiTests : IClassFixture<ForecastApiFactory>
{
    private readonly ForecastApiFactory _factory;

    public ApiTests(ForecastApiFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task Live_health_models_and_a_lock_round_trip()
    {
        var client = _factory.CreateClient();
        var live = await client.GetAsync("/health/live");
        Assert.Equal(HttpStatusCode.OK, live.StatusCode);
        var ready = await client.GetAsync("/health/ready");
        Assert.Equal(HttpStatusCode.OK, ready.StatusCode);

        var models = await client.GetFromJsonAsync<JsonElement>("/models");
        Assert.Contains(models.GetProperty("models").EnumerateArray(), model => model.GetProperty("role").GetString() == "champion");

        var created = await client.PostAsJsonAsync("/forecasts", new
        {
            matchId = "api-chess-1",
            sport = "chess",
            startsAt = "2026-12-01T15:00:00Z",
            sideA = new { id = "a", rating = 1610, rd = 55, sigma = 0.06, form = 0.57 },
            sideB = new { id = "b", rating = 1490, rd = 75, sigma = 0.06, form = 0.44 },
            home = "neutral",
            white = "side_a",
        });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var body = await created.Content.ReadFromJsonAsync<JsonElement>();
        var id = body.GetProperty("id").GetGuid();
        var first = body.GetProperty("outcomes").EnumerateArray().Select(outcome => outcome.GetProperty("probability").GetDouble()).Sum();
        Assert.Equal(1, first, precision: 6);
        Assert.False(body.GetProperty("alreadyLocked").GetBoolean());

        var again = await client.PostAsJsonAsync("/forecasts", new
        {
            matchId = "api-chess-1",
            sport = "chess",
            startsAt = "2026-12-01T15:00:00Z",
            sideA = new { id = "a", rating = 1900, rd = 30, sigma = 0.06, form = 0.9 },
            sideB = new { id = "b", rating = 1200, rd = 30, sigma = 0.06, form = 0.1 },
            white = "side_a",
        });
        Assert.Equal(HttpStatusCode.OK, again.StatusCode);
        var second = await again.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(second.GetProperty("alreadyLocked").GetBoolean());
        Assert.Equal(id, second.GetProperty("id").GetGuid());
        Assert.Equal(
            body.GetProperty("outcomes")[0].GetProperty("probability").GetDouble(),
            second.GetProperty("outcomes")[0].GetProperty("probability").GetDouble(),
            precision: 9);

        var fetched = await client.GetFromJsonAsync<JsonElement>($"/forecasts/{id}");
        Assert.Equal("api-chess-1", fetched.GetProperty("matchId").GetString());

        var changed = await client.PutAsJsonAsync($"/forecasts/{id}", new { outcomes = new[] { 1, 0, 0 } });
        Assert.Equal(HttpStatusCode.MethodNotAllowed, changed.StatusCode);
    }

    [Fact]
    public async Task A_forecast_after_the_start_is_rejected()
    {
        var client = _factory.CreateClient();
        var response = await client.PostAsJsonAsync("/forecasts", new
        {
            matchId = "api-late",
            sport = "cricket",
            startsAt = "2026-11-16T11:00:00Z",
            sideA = new { id = "home", rating = 1550, rd = 60, form = 0.5 },
            sideB = new { id = "away", rating = 1510, rd = 60, form = 0.5 },
            home = "side_a",
        });
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("AfterStart", body.GetProperty("reason").GetString());
    }

    [Fact]
    public async Task An_id_lookup_uses_the_rating_source()
    {
        var client = _factory.CreateClient();
        var response = await client.PostAsJsonAsync("/forecasts", new
        {
            matchId = "api-lookup",
            sport = "chess",
            startsAt = "2026-12-02T15:00:00Z",
            sideAId = "chess-player-a",
            sideBId = "chess-player-b",
            white = "side_b",
        });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }

    [Fact]
    public async Task Promotion_endpoint_records_a_decision()
    {
        var client = _factory.CreateClient();
        var response = await client.PostAsync("/models/promotions?sport=chess", content: null);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(body.GetProperty("promoted").GetBoolean());
        Assert.False(string.IsNullOrWhiteSpace(body.GetProperty("reason").GetString()));
    }

    [Fact]
    public async Task Forecast_api_is_not_indexed()
    {
        var client = _factory.CreateClient();
        var health = await client.GetAsync("/health/live");
        var robots = await client.GetAsync("/robots.txt");
        Assert.Equal(HttpStatusCode.OK, health.StatusCode);
        Assert.Equal(HttpStatusCode.OK, robots.StatusCode);
        Assert.Equal("noindex, nofollow", Assert.Single(health.Headers.GetValues("X-Robots-Tag")));
        Assert.Equal("noindex, nofollow", Assert.Single(robots.Headers.GetValues("X-Robots-Tag")));
        Assert.Equal("User-agent: *\nDisallow: /\n", (await robots.Content.ReadAsStringAsync()).Replace("\r\n", "\n"));
    }
}
