using BestOnThePlanet.Forecast.Core;
using BestOnThePlanet.Forecast.Infrastructure;

namespace BestOnThePlanet.Forecast.Tests;

public sealed class OddsTests
{
    [Fact]
    public void Proportional_removal_divides_out_the_overround()
    {
        var prices = new[] { new QuotedPrice("side_a", 1.8), new QuotedPrice("side_b", 2.1) };
        var devig = OddsMath.Devig(Sport.Cricket, prices, OddsRemoval.Proportional);
        Assert.Equal(0.03174603174603163, devig.Overround, precision: 9);
        Assert.Equal(0.5384615384615385, devig.Implied.ProbabilityOf("side_a"), precision: 9);
        Assert.Equal(0.46153846153846156, devig.Implied.ProbabilityOf("side_b"), precision: 9);
        Assert.Equal(1, devig.Implied.ToArray().Sum(), precision: 9);
        Assert.Null(devig.InsiderShare);
    }

    [Fact]
    public void Shin_removes_the_margin_and_stays_a_probability()
    {
        var prices = new[] { new QuotedPrice("side_a", 1.8), new QuotedPrice("side_b", 2.1) };
        var devig = OddsMath.Devig(Sport.Cricket, prices, OddsRemoval.Shin);
        Assert.Equal(1, devig.Implied.ToArray().Sum(), precision: 8);
        Assert.Equal(0.5396825397, devig.Implied.ProbabilityOf("side_a"), precision: 6);
        Assert.NotNull(devig.InsiderShare);
        Assert.True(devig.InsiderShare > 0);
        var fair = OddsMath.Devig(Sport.Cricket, [new QuotedPrice("side_a", 2), new QuotedPrice("side_b", 2)], OddsRemoval.Shin);
        Assert.Equal(0, fair.Overround, precision: 9);
        Assert.Equal(0.5, fair.Implied.ProbabilityOf("side_a"), precision: 9);
    }

    [Fact]
    public void A_three_way_book_normalises()
    {
        var prices = new[]
        {
            new QuotedPrice("side_a", 2.6),
            new QuotedPrice("draw", 3.5),
            new QuotedPrice("side_b", 2.9),
        };
        var devig = OddsMath.Devig(Sport.Chess, prices, OddsRemoval.Proportional);
        Assert.Equal(1, devig.Implied.ToArray().Sum(), precision: 9);
        Assert.True(devig.Overround > 0);
    }

    [Fact]
    public async Task Late_odds_are_rejected_and_a_second_lock_is_unchanged()
    {
        var database = new InMemoryForecastDatabase();
        var clock = new FixedClock(new DateTimeOffset(2026, 11, 16, 12, 0, 0, TimeSpan.Zero));
        var service = new OddsService(database, clock);
        var start = clock.UtcNow.AddDays(2);
        var quote = Quote(start, start.AddHours(-3), 1.7, 4.4);
        var first = await service.LockAsync(quote, CancellationToken.None);
        var different = await service.LockAsync(quote with { Prices = [new QuotedPrice("side_a", 1.2), new QuotedPrice("side_b", 6)] }, CancellationToken.None);
        Assert.False(first.AlreadyLocked);
        Assert.True(different.AlreadyLocked);
        Assert.Equal(1.7, different.Odds.Prices[0].DecimalOdds, precision: 9);

        var lateCapture = Assert.ThrowsAsync<ForecastRejectedException>(() =>
            service.LockAsync(Quote(start, start, 1.7, 4.4) with { MatchId = "other" }, CancellationToken.None));
        Assert.Equal(ForecastRejection.AfterStart, (await lateCapture).Reason);

        clock.UtcNow = start;
        var afterStart = await Assert.ThrowsAsync<ForecastRejectedException>(() =>
            service.LockAsync(Quote(start, start.AddHours(-1), 1.7, 4.4) with { MatchId = "later" }, CancellationToken.None));
        Assert.Equal(ForecastRejection.AfterStart, afterStart.Reason);
    }

    [Fact]
    public async Task Market_scoring_is_idempotent()
    {
        var database = new InMemoryForecastDatabase();
        database.SeedDefaults();
        var clock = new FixedClock(new DateTimeOffset(2026, 11, 1, 0, 0, 0, TimeSpan.Zero));
        var forecasts = new ForecastService(database, database, new StubPredictor(Cricket()), database, database, clock);
        await forecasts.LockAsync(new ForecastRequest(
            "c-odds",
            Sport.Cricket,
            clock.UtcNow.AddDays(1),
            new SideState("a", 1600, 50, 0.06, 0.55),
            new SideState("b", 1500, 70, 0.06, 0.45),
            null,
            null,
            HomeAdvantage.SideA,
            PieceColour.NotApplicable), CancellationToken.None);
        await new OddsService(database, clock).LockAsync(Quote(clock.UtcNow.AddDays(1), clock.UtcNow, 1.8, 2.1) with { MatchId = "c-odds" }, CancellationToken.None);
        var scoring = new ResultScoringService(database, database, database, database, new StubPredictor(Cricket()), clock);
        var body = ResultMessageParser.Serialise(new MatchResultMessage("c-odds", Sport.Cricket, MatchOutcome.SideA, clock.UtcNow));
        await scoring.HandleAsync("odds-msg", body, CancellationToken.None);
        await scoring.HandleAsync("odds-msg", body, CancellationToken.None);
        Assert.Equal(1, database.MarketScoreCount);
        var report = await new EvaluationService(database, database).BuildAsync(Sport.Cricket, CancellationToken.None);
        var comparison = Assert.Single(report.Markets, row => row.ModelName == "baseline-glicko2");
        Assert.Equal(1, comparison.SampleSize);
        Assert.Contains("proves nothing", comparison.Note, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Bootstrap_difference_is_signed_and_a_tie_covers_zero()
    {
        var better = OddsMath.MeanDifference([0.2, 0.2, 0.2, 0.2], [0.4, 0.4, 0.4, 0.4], 200, 7);
        Assert.Equal(-0.2, better.Mean, precision: 9);
        Assert.True(better.High < 0);
        var tie = OddsMath.MeanDifference([0.2, 0.4], [0.4, 0.2], 400, 9);
        Assert.Equal(0, tie.Mean, precision: 9);
        Assert.True(tie.Low <= 0 && tie.High >= 0);
    }

    [Fact]
    public void Csv_odds_round_trip()
    {
        var quote = Quote(DateTimeOffset.UnixEpoch.AddDays(2), DateTimeOffset.UnixEpoch, 1.9, 2.05);
        var csv = OddsFile.WriteCsv([quote]);
        var read = Assert.Single(OddsFile.ParseCsv(csv));
        Assert.Equal(quote.Bookmaker, read.Bookmaker);
        Assert.Equal(2, read.Prices.Count);
        Assert.Equal(1.9, read.Prices[0].DecimalOdds, precision: 4);
    }

    [Fact]
    public void Model_file_writes_do_not_tear_the_payload()
    {
        var directory = Path.Combine(Path.GetTempPath(), "forecast-lock-" + Guid.NewGuid().ToString("n"));
        Directory.CreateDirectory(directory);
        var path = Path.Combine(directory, "model.zip");
        var payloads = new[] { new string('a', 50_000), new string('b', 50_000), new string('c', 50_000) };
        Parallel.ForEach(payloads, payload =>
        {
            ModelFileLock.Replace(path, temp => File.WriteAllText(temp, payload));
        });
        var written = File.ReadAllText(path);
        Assert.Contains(written, payloads);
        Assert.Equal(50_000, written.Length);
    }

    private static MarketQuote Quote(DateTimeOffset startsAt, DateTimeOffset capturedAt, double sideA, double sideB) => new(
        "m-odds",
        Sport.Cricket,
        "fixture-book",
        "unit-test",
        capturedAt,
        startsAt,
        OddsRemoval.Proportional,
        [new QuotedPrice("side_a", sideA), new QuotedPrice("side_b", sideB)]);

    private static OutcomeDistribution Cricket() =>
        OutcomeDistribution.FromLabelMap(Sport.Cricket, new Dictionary<string, double> { ["side_a"] = 0.6, ["side_b"] = 0.4 });
}
