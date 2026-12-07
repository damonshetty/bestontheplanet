using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using BestOnThePlanet.Forecast.Core;
using BestOnThePlanet.Forecast.Hosting;
using BestOnThePlanet.Forecast.Infrastructure;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace BestOnThePlanet.Forecast.Tests;

public sealed class PublicSnapshotTests
{
    [Fact]
    public void The_synthetic_builder_hides_the_canary()
    {
        var built = SyntheticSnapshot();

        Assert.Equal(4, built.Upcoming.Count);
        Assert.Contains(built.Upcoming, row => row.UntrustedSource is not null && row.UntrustedSource.Contains(PublicCopy.Canary, StringComparison.Ordinal));

        var projected = PublicProjection.Serialize(PublicProjection.Upcoming(built, null))
            + PublicProjection.Serialize(PublicProjection.Track(built, null))
            + PublicProjection.Serialize(PublicProjection.ModelCard(built))
            + PublicProjection.Serialize(PublicProjection.Forecast(built.Upcoming[1]));
        Assert.False(PublicProjection.ContainsBanned(projected));
        Assert.Contains(PublicCopy.Disclaimer, projected, StringComparison.Ordinal);
        Assert.Contains(PublicCopy.DisclaimerUrl, projected, StringComparison.Ordinal);
        Assert.DoesNotContain(PublicCopy.Canary, projected, StringComparison.Ordinal);
        Assert.DoesNotContain("untrustedSource", projected, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void The_committed_snapshot_matches_the_published_track()
    {
        var root = ForecastRoot();
        var committed = PublicSnapshotFile.Load(Path.Combine(root, "snapshot", "public.json"));
        using var track = JsonDocument.Parse(File.ReadAllText(Path.Combine(root, "..", "..", "data", "live", "track.json")));
        var fixtures = track.RootElement.GetProperty("fixtures").EnumerateArray()
            .ToDictionary(fixture => fixture.GetProperty("id").GetString()!, fixture => fixture);
        var locked = track.RootElement.GetProperty("predictions").EnumerateArray()
            .Where(prediction => prediction.GetProperty("locked").GetBoolean())
            .Select(prediction =>
            {
                var fixture = fixtures[prediction.GetProperty("fixtureId").GetString()!];
                return (prediction, name: fixture.GetProperty("name").GetString()!);
            })
            .OrderBy(row => row.prediction.GetProperty("startsAt").GetString(), StringComparer.Ordinal)
            .ThenBy(row => row.name, StringComparer.Ordinal)
            .ThenBy(row => row.prediction.GetProperty("id").GetString(), StringComparer.Ordinal)
            .ToList();

        var evaluated = track.RootElement.GetProperty("evaluations").EnumerateArray()
            .Select(evaluation => evaluation.GetProperty("predictionId").GetString())
            .ToHashSet();
        using var report = JsonDocument.Parse(File.ReadAllText(Path.Combine(root, "..", "..", "data", "backtests", "report.json")));

        Assert.Equal("locked-cricket-track", committed.Publication);
        Assert.False(committed.ContainsBookmakerOdds);
        Assert.Equal(PublicCopy.Disclaimer, committed.Disclaimer);
        Assert.Equal(locked.Count, committed.Upcoming.Count);
        Assert.Equal(evaluated.Count, committed.TrackRecord.Count);
        Assert.Equal(report.RootElement.GetArrayLength(), committed.SiteBacktest.Count);
        Assert.All(committed.TrackRecord, row => Assert.Contains(row.MatchId, evaluated));
        Assert.DoesNotContain(PublicCopy.Canary, File.ReadAllText(Path.Combine(root, "snapshot", "public.json")), StringComparison.Ordinal);

        for (var index = 0; index < locked.Count; index++)
        {
            var source = locked[index].prediction;
            var row = committed.Upcoming[index];
            Assert.Equal(source.GetProperty("id").GetString(), row.MatchId);
            Assert.Equal(source.GetProperty("modelVersion").GetString(), row.ModelVersion);
            var expected = source.GetProperty("probabilities").EnumerateArray().ToList();
            Assert.Equal(expected.Count, row.Outcomes.Count);
            for (var outcome = 0; outcome < expected.Count; outcome++)
            {
                Assert.Equal(expected[outcome].GetProperty("id").GetString(), row.Outcomes[outcome].Id);
                Assert.Equal(expected[outcome].GetProperty("probability").GetDouble(), row.Outcomes[outcome].Probability, precision: 9);
            }
        }

        var projected = PublicProjection.Serialize(PublicProjection.Upcoming(committed, null))
            + PublicProjection.Serialize(PublicProjection.Track(committed, null))
            + PublicProjection.Serialize(PublicProjection.ModelCard(committed));
        Assert.False(PublicProjection.ContainsBanned(projected));
        Assert.Contains("Namibia", projected, StringComparison.Ordinal);
        Assert.DoesNotContain(PublicCopy.Canary, projected, StringComparison.Ordinal);
        Assert.DoesNotContain("bookmaker", projected, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("Cricsheet", projected, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Public_mode_serves_probabilities_and_closes_writes()
    {
        var snapshot = SyntheticSnapshot();
        await using var app = Start(snapshot, new ShowcaseSafetyOptions
        {
            BearerToken = "local-test-token",
            RequireTokenForSensitive = true,
            PerIpLimit = 100,
            GlobalLimit = 100,
            WindowSeconds = 60,
            IsSensitive = ShowcaseSafetyOptions.ForecastSensitive,
        });
        var client = Client(app);

        var upcoming = await client.GetFromJsonAsync<JsonElement>("/forecasts/upcoming");
        Assert.Equal(PublicCopy.Disclaimer, upcoming.GetProperty("disclaimer").GetString());
        Assert.Equal(PublicCopy.DisclaimerUrl, upcoming.GetProperty("disclaimerUrl").GetString());
        Assert.Equal(4, upcoming.GetProperty("forecasts").GetArrayLength());
        Assert.Contains(PublicCopy.Disclaimer, upcoming.GetProperty("forecasts")[0].GetProperty("disclaimer").GetString(), StringComparison.Ordinal);
        var body = upcoming.GetRawText();
        Assert.DoesNotContain("bookmaker", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(PublicCopy.Canary, body, StringComparison.Ordinal);
        Assert.DoesNotContain("untrustedSource", body, StringComparison.OrdinalIgnoreCase);

        var one = await client.GetFromJsonAsync<JsonElement>("/forecasts/upcoming-chess-02");
        Assert.Equal(PublicCopy.Disclaimer, one.GetProperty("disclaimer").GetString());
        Assert.Contains("begambleaware.org", one.GetProperty("disclaimerUrl").GetString(), StringComparison.Ordinal);
        Assert.DoesNotContain(PublicCopy.Canary, one.GetRawText(), StringComparison.Ordinal);
        var sum = one.GetProperty("outcomes").EnumerateArray().Sum(outcome => outcome.GetProperty("probability").GetDouble());
        Assert.Equal(1, sum, precision: 6);

        var track = await client.GetStringAsync("/track-record?sport=chess");
        Assert.Contains(PublicCopy.Disclaimer, track, StringComparison.Ordinal);
        Assert.Contains("brier", track, StringComparison.OrdinalIgnoreCase);
        var calibration = await client.GetStringAsync("/calibration");
        Assert.Contains(PublicCopy.DisclaimerUrl, calibration, StringComparison.Ordinal);
        var card = await client.GetStringAsync("/model-card");
        Assert.Contains("baseline-glicko2", card, StringComparison.Ordinal);
        Assert.Contains("Cricsheet", card, StringComparison.Ordinal);
        Assert.DoesNotContain("bookmaker", card, StringComparison.OrdinalIgnoreCase);

        var locked = await client.PostAsJsonAsync("/forecasts", new { matchId = "x" });
        Assert.Equal(HttpStatusCode.Unauthorized, locked.StatusCode);
        var odds = await client.GetAsync("/odds?matchId=upcoming-chess-01");
        Assert.Equal(HttpStatusCode.Unauthorized, odds.StatusCode);
        var evaluation = await client.GetAsync("/evaluation");
        Assert.Equal(HttpStatusCode.Unauthorized, evaluation.StatusCode);

        client.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", "wrong-token");
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsync("/results", new StringContent("{}"))).StatusCode);
        client.DefaultRequestHeaders.Remove("Authorization");
        client.DefaultRequestHeaders.Add("X-Api-Key", "local-test-token");
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsync("/forecasts", new StringContent("{}"))).StatusCode);

        client.DefaultRequestHeaders.Remove("X-Api-Key");
        client.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", "local-test-token");
        var closed = await client.PostAsync("/forecasts", new StringContent("{}"));
        Assert.Equal(HttpStatusCode.Forbidden, closed.StatusCode);
        var closedBody = await closed.Content.ReadAsStringAsync();
        Assert.Contains("read-only", closedBody, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("decimal", closedBody, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/odds")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PutAsync("/forecasts/upcoming-chess-01", new StringContent("{}"))).StatusCode);
    }

    [Fact]
    public async Task Cors_rate_limit_kill_switch_and_forwarded_addresses()
    {
        var snapshot = PublicSnapshotFile.Load(Path.Combine(ForecastRoot(), "snapshot", "public.json"));
        await using var app = Start(snapshot, new ShowcaseSafetyOptions
        {
            PerIpLimit = 2,
            GlobalLimit = 10,
            WindowSeconds = 60,
            IsSensitive = ShowcaseSafetyOptions.ForecastSensitive,
        });
        var client = Client(app);

        using var allowed = new HttpRequestMessage(HttpMethod.Get, "/forecasts/upcoming");
        allowed.Headers.Add("Origin", "https://bestontheplanet.org");
        var allowedResponse = await client.SendAsync(allowed);
        Assert.Equal("https://bestontheplanet.org", allowedResponse.Headers.GetValues("Access-Control-Allow-Origin").Single());

        using var blocked = new HttpRequestMessage(HttpMethod.Options, "/forecasts/upcoming");
        blocked.Headers.Add("Origin", "https://evil.example");
        var blockedResponse = await client.SendAsync(blocked);
        Assert.Equal(HttpStatusCode.Forbidden, blockedResponse.StatusCode);
        Assert.False(blockedResponse.Headers.Contains("Access-Control-Allow-Origin"));

        var second = await client.GetAsync("/model-card");
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        var third = await client.GetAsync("/calibration");
        Assert.Equal(HttpStatusCode.TooManyRequests, third.StatusCode);
        AssertNoIndex(third);
        Assert.True(third.Headers.RetryAfter?.Delta is { } delta && delta.TotalSeconds >= 1);
        var limited = await third.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(limited.GetProperty("retryAfterSeconds").GetInt32() >= 1);

        await using var killed = Start(snapshot, new ShowcaseSafetyOptions { KillSwitch = true, KillMessage = "The public forecast service is turned off." });
        var killedClient = Client(killed);
        var live = await killedClient.GetAsync("/health/live");
        Assert.Equal(HttpStatusCode.OK, live.StatusCode);
        AssertNoIndex(live);
        var down = await killedClient.GetAsync("/forecasts/upcoming");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, down.StatusCode);
        AssertNoIndex(down);
        Assert.Contains("turned off", await down.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        var robots = await killedClient.GetAsync("/robots.txt");
        Assert.Equal(HttpStatusCode.OK, robots.StatusCode);
        AssertNoIndex(robots);
        Assert.Equal("User-agent: *\nDisallow: /\n", (await robots.Content.ReadAsStringAsync()).Replace("\r\n", "\n"));

        var context = new Microsoft.AspNetCore.Http.DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse("203.0.113.9");
        context.Request.Headers["X-Forwarded-For"] = "198.51.100.4";
        Assert.Equal("203.0.113.9", ClientAddress.Resolve(context, trustIngress: true));
        context.Connection.RemoteIpAddress = IPAddress.Parse("10.1.0.4");
        Assert.Equal("198.51.100.4", ClientAddress.Resolve(context, trustIngress: true));
        Assert.Equal("10.1.0.4", ClientAddress.Resolve(context, trustIngress: false));
    }

    [Fact]
    public async Task Public_responses_are_not_indexed()
    {
        var snapshot = PublicSnapshotFile.Load(Path.Combine(ForecastRoot(), "snapshot", "public.json"));
        await using var app = Start(snapshot, new ShowcaseSafetyOptions
        {
            BearerToken = "local-test-token",
            RequireTokenForSensitive = true,
            PerIpLimit = 100,
            GlobalLimit = 100,
            IsSensitive = ShowcaseSafetyOptions.ForecastSensitive,
        });
        var client = Client(app);

        var health = await client.GetAsync("/health/live");
        var upcoming = await client.GetAsync("/forecasts/upcoming");
        var locked = await client.PostAsync("/forecasts", new StringContent("{}"));
        var robots = await client.GetAsync("/robots.txt");

        Assert.Equal(HttpStatusCode.OK, health.StatusCode);
        Assert.Equal(HttpStatusCode.OK, upcoming.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, locked.StatusCode);
        Assert.Equal(HttpStatusCode.OK, robots.StatusCode);
        AssertNoIndex(health);
        AssertNoIndex(upcoming);
        AssertNoIndex(locked);
        AssertNoIndex(robots);
        Assert.Equal("User-agent: *\nDisallow: /\n", (await robots.Content.ReadAsStringAsync()).Replace("\r\n", "\n"));
    }

    [Fact]
    public void Reload_rejects_prices_and_keeps_the_disclaimer()
    {
        var json = File.ReadAllText(Path.Combine(ForecastRoot(), "snapshot", "public.json"));
        Assert.True(PublicSnapshotFile.TryParse(json, out var parsed, out var error), error);
        Assert.Equal(PublicCopy.Disclaimer, parsed.Disclaimer);
        Assert.Equal(PublicCopy.DisclaimerUrl, parsed.DisclaimerUrl);
        Assert.False(parsed.ContainsBookmakerOdds);

        var priced = json.Replace("\"containsBookmakerOdds\": false", "\"containsBookmakerOdds\": true", StringComparison.Ordinal);
        Assert.False(PublicSnapshotFile.TryParse(priced, out _, out _));

        var source = new PublicSnapshotSource(parsed);
        var poisoned = JsonSerializer.Deserialize<PublicSnapshot>(priced, PublicSnapshotFile.JsonOptions);
        Assert.NotNull(poisoned);
        Assert.Throws<InvalidDataException>(() => source.Replace(poisoned));
        Assert.False(source.Current.ContainsBookmakerOdds);
        Assert.Equal(PublicCopy.Disclaimer, source.Current.Disclaimer);
    }

    private static void AssertNoIndex(HttpResponseMessage response)
    {
        Assert.True(response.Headers.TryGetValues("X-Robots-Tag", out var values));
        Assert.Equal("noindex, nofollow", Assert.Single(values));
    }

    private static WebApplication Start(PublicSnapshot snapshot, ShowcaseSafetyOptions options)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddSingleton(new PublicSnapshotSource(snapshot));
        builder.Services.AddSingleton(options);
        var app = builder.Build();
        app.UseShowcaseSafety();
        app.MapPublicForecastApi();
        app.Start();
        return app;
    }

    private static HttpClient Client(WebApplication app) => new() { BaseAddress = new Uri(app.Urls.Single()) };

    private static PublicSnapshot SyntheticSnapshot()
    {
        var root = ForecastRoot();
        return PublicSnapshotBuilder.Build(new SnapshotBuildRequest(
            Path.Combine(root, "fixtures", "history.json"),
            Path.Combine(root, "reports", "backtest.json"),
            Path.Combine(root, "..", "..", "data", "backtests", "report.json"),
            new DateTimeOffset(2026, 11, 16, 12, 0, 0, TimeSpan.Zero)));
    }

    private static string ForecastRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "BestOnThePlanet.Forecast.sln")))
            {
                return dir.FullName;
            }
        }

        throw new DirectoryNotFoundException("Could not find the forecast service root.");
    }
}
