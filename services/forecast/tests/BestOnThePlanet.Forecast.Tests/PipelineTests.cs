using BestOnThePlanet.Forecast.Core;
using BestOnThePlanet.Forecast.Infrastructure;

namespace BestOnThePlanet.Forecast.Tests;

public sealed class PipelineTests
{
    [Fact]
    public void Parser_rejects_poison_and_cricket_draws()
    {
        Assert.False(ResultMessageParser.TryParse("not-json", out _, out var jsonError));
        Assert.Contains("JSON", jsonError, StringComparison.OrdinalIgnoreCase);
        Assert.False(ResultMessageParser.TryParse("{}", out _, out var missing));
        Assert.Contains("matchId", missing, StringComparison.OrdinalIgnoreCase);
        Assert.False(ResultMessageParser.TryParse("""{"matchId":"m","sport":"cricket","outcome":"draw"}""", out _, out var draw));
        Assert.Contains("draw", draw, StringComparison.OrdinalIgnoreCase);
        Assert.True(ResultMessageParser.TryParse("""{"matchId":"m","sport":"chess","outcome":"side_a"}""", out var message, out _));
        Assert.Equal(MatchOutcome.SideA, message.Outcome);
    }

    [Fact]
    public async Task A_duplicate_result_does_not_double_score()
    {
        var database = new InMemoryForecastDatabase();
        database.SeedDefaults();
        var clock = new FixedClock(new DateTimeOffset(2026, 11, 1, 0, 0, 0, TimeSpan.Zero));
        var challenger = OutcomeDistribution.FromLabelMap(Sport.Chess, new Dictionary<string, double>
        {
            ["side_a"] = 0.5,
            ["draw"] = 0.2,
            ["side_b"] = 0.3,
        });
        var forecasts = new ForecastService(database, database, new StubPredictor(challenger), database, database, clock);
        var locked = await forecasts.LockAsync(new ForecastRequest(
            "live-1",
            Sport.Chess,
            clock.UtcNow.AddDays(3),
            new SideState("a", 1700, 40, 0.06, 0.6),
            new SideState("b", 1500, 90, 0.06, 0.4),
            null,
            null,
            HomeAdvantage.Neutral,
            PieceColour.SideAWhite), CancellationToken.None);

        var scoring = new ResultScoringService(database, database, database, database, new StubPredictor(challenger), clock);
        var body = ResultMessageParser.Serialise(new MatchResultMessage("live-1", Sport.Chess, MatchOutcome.SideA, clock.UtcNow));
        var first = await scoring.HandleAsync("msg-1", body, CancellationToken.None);
        var second = await scoring.HandleAsync("msg-1", body, CancellationToken.None);
        Assert.Equal(MessageDisposition.Complete, first.Disposition);
        Assert.StartsWith("scored", first.Detail, StringComparison.Ordinal);
        Assert.Equal("duplicate", second.Detail);
        Assert.Equal(2, database.ScoreCount);

        var rows = await database.ListForForecastAsync(locked.Forecast.Id, CancellationToken.None);
        var champion = rows.Single(row => row.ModelVersionId == locked.Forecast.ModelVersionId);
        var expected = Scoring.Score(locked.Forecast.Distribution, MatchOutcome.SideA)!.Value;
        Assert.Equal(expected.Brier, champion.Brier, precision: 9);
        Assert.Contains(rows, row => row.ModelName == "mlnet-sdca");
    }

    [Fact]
    public async Task Champion_score_uses_the_locked_distribution()
    {
        var database = new InMemoryForecastDatabase();
        var champion = database.AddModel(Sport.Cricket, "baseline-glicko2", "1.0.0", ModelKind.Baseline, ModelRole.Champion);
        var distribution = OutcomeDistribution.FromLabelMap(Sport.Cricket, new Dictionary<string, double> { ["side_a"] = 0.25, ["side_b"] = 0.75 });
        var forecast = new LockedForecast(
            Guid.NewGuid(),
            "c-1",
            Sport.Cricket,
            DateTimeOffset.UnixEpoch.AddDays(1),
            DateTimeOffset.UnixEpoch,
            champion.Id,
            BaselineTests.SampleFeatures(Sport.Cricket, 1500, 80, 1500, 80) with { Colour = PieceColour.NotApplicable },
            distribution);
        await database.AddAsync(forecast, CancellationToken.None);
        var scoring = new ResultScoringService(database, database, database, database, new StubPredictor(distribution), new FixedClock(DateTimeOffset.UnixEpoch));
        await scoring.HandleAsync("msg", ResultMessageParser.Serialise(new MatchResultMessage("c-1", Sport.Cricket, MatchOutcome.SideB, null)), CancellationToken.None);
        var score = Assert.Single(await database.ListForForecastAsync(forecast.Id, CancellationToken.None));
        Assert.Equal(Scoring.MulticlassBrier([0.25, 0.75], 1), score.Brier, precision: 9);
    }

    [Fact]
    public void Invalid_messages_reach_the_dead_letter_queue_after_max_delivery_and_can_be_replayed()
    {
        var broker = new DeliveryBroker(maxDelivery: 3);
        broker.Send("this is not json");
        broker.Drain(body => ResultMessageParser.TryParse(body, out _, out var error)
            ? MessageHandling.Complete("ok")
            : MessageHandling.Abandon(error));
        var dead = Assert.Single(broker.Peek());
        Assert.Equal("this is not json", dead);
        Assert.Equal(1, broker.Replay());
        Assert.Empty(broker.Peek());
    }
}

public sealed class PayloadAndHistoryTests
{
    [Fact]
    public void Ratings_sql_is_a_single_select_and_the_connection_is_read_only()
    {
        PayloadRatings.EnsureSelectOnly(PayloadRatings.Sql);
        Assert.StartsWith("SELECT", PayloadRatings.Sql.Trim(), StringComparison.OrdinalIgnoreCase);
        Assert.Contains("ranking_snapshots", PayloadRatings.Sql, StringComparison.Ordinal);
        var exception = Assert.Throws<InvalidOperationException>(() => PayloadRatings.EnsureSelectOnly("SELECT 1; DELETE FROM ranking_snapshots"));
        Assert.Contains("DELETE", exception.Message, StringComparison.Ordinal);
        Assert.Contains("default_transaction_read_only=on", PayloadRatings.WithReadOnly("Host=localhost;Database=bestontheplanet"));
    }

    [Fact]
    public void Csv_and_json_round_trip_the_synthetic_fixture()
    {
        var original = SyntheticHistory.Create(perSport: 12);
        var csv = CsvHistory.Write(original.Where(match => match.Sport == Sport.Cricket));
        var read = HistoryMapping.ReadCsv(csv);
        Assert.Equal(12, read.Count);
        Assert.Equal(original.First(match => match.Sport == Sport.Cricket).MatchId, read[0].MatchId);
        Assert.Equal(original.First(match => match.Sport == Sport.Cricket).Outcome, read[0].Outcome);
        Assert.DoesNotContain("lichess", csv, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("cricsheet", csv, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Synthetic_history_has_both_sports_and_no_outcome_on_the_feature_type()
    {
        var matches = SyntheticHistory.Create();
        Assert.Equal(96, matches.Count(match => match.Sport == Sport.Chess));
        Assert.Equal(96, matches.Count(match => match.Sport == Sport.Cricket));
        Assert.Contains(matches, match => match.Sport == Sport.Chess && match.Outcome == MatchOutcome.Draw);
        Assert.DoesNotContain(matches, match => match.Sport == Sport.Cricket && match.Outcome == MatchOutcome.Draw);
        Assert.DoesNotContain(typeof(MatchFeatures).GetProperties(), property => property.Name == "Outcome");
    }
}
