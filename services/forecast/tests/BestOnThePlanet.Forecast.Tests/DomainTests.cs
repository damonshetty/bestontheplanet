using BestOnThePlanet.Forecast.Core;

namespace BestOnThePlanet.Forecast.Tests;

public sealed class Glicko2Tests
{
    [Fact]
    public void Matches_glickman_worked_example()
    {
        var next = Glicko2.UpdatePeriod(
            new Glicko2.Player(1500, 200, 0.06),
            [
                new Glicko2.Game(1400, 30, 1),
                new Glicko2.Game(1550, 100, 0),
                new Glicko2.Game(1700, 300, 0),
            ],
            0.5);

        Assert.Equal(1464.06, next.Rating, precision: 1);
        Assert.Equal(151.52, next.Rd, precision: 1);
        Assert.Equal(0.05999, next.Sigma, precision: 4);
    }

    [Fact]
    public void Raises_the_winner_and_shrinks_deviation()
    {
        var start = new Glicko2.Player(1500, 200, 0.06);
        var opponent = new Glicko2.Game(1500, 200, 1);
        var winner = Glicko2.UpdatePeriod(start, [opponent], 0.5);
        var loser = Glicko2.UpdatePeriod(start, [opponent with { Score = 0 }], 0.5);
        Assert.True(winner.Rating > start.Rating);
        Assert.True(loser.Rating < start.Rating);
        Assert.Equal(winner.Rating - start.Rating, start.Rating - loser.Rating, precision: 6);
        Assert.True(winner.Rd < start.Rd);
    }

    [Fact]
    public void Widens_deviation_across_empty_periods_and_caps_it()
    {
        var fresh = new Glicko2.Player(1600, 80, 0.06);
        var idle = Glicko2.InflateDeviation(fresh, 40, 350);
        var capped = Glicko2.InflateDeviation(fresh, 5000, 350);
        Assert.True(idle.Rd > fresh.Rd);
        Assert.Equal(fresh.Rating, idle.Rating);
        Assert.Equal(350, capped.Rd);
    }

    [Fact]
    public void Shrinks_toward_even_as_deviation_grows()
    {
        Assert.Equal(1, Glicko2.UncertaintyShrink(0));
        Assert.True(Glicko2.UncertaintyShrink(80) > Glicko2.UncertaintyShrink(350));
        Assert.InRange(Glicko2.UncertaintyShrink(350), 0.5, 0.75);
    }

    [Fact]
    public void Expected_score_is_symmetric()
    {
        var left = Glicko2.ExpectedScore(1700, 80, 1500, 120);
        var right = Glicko2.ExpectedScore(1500, 120, 1700, 80);
        Assert.Equal(1, left + right, precision: 9);
        Assert.True(left > 0.5);
    }
}

public sealed class ScoringTests
{
    [Fact]
    public void Scores_a_perfect_forecast_at_zero_and_a_coin_as_a_tie()
    {
        Assert.Equal(0, Scoring.MulticlassBrier([1, 0], 0));
        Assert.Equal(0, Scoring.LogLoss([1, 0], 0), precision: 12);
        Assert.Equal(1, Scoring.SoleAccuracy([1, 0], 0));
        Assert.Equal(0.5, Scoring.MulticlassBrier([0.5, 0.5], 0), precision: 12);
        Assert.Equal(Math.Log(2), Scoring.LogLoss([0.5, 0.5], 0), precision: 12);
        Assert.Equal(0, Scoring.SoleAccuracy([0.5, 0.5], 0));
        Assert.Equal(0.125, Scoring.MulticlassBrier([0.25, 0.75], 1), precision: 12);
        Assert.Equal(1, Scoring.SoleAccuracy([0.25, 0.75], 1));
        Assert.Equal(0, Scoring.SoleAccuracy([0.25, 0.75], 0));
    }

    [Fact]
    public void Calibration_counts_add_up()
    {
        var scores = new[]
        {
            ScoreOf([0.8, 0.2], MatchOutcome.SideA),
            ScoreOf([0.8, 0.2], MatchOutcome.SideB),
            ScoreOf([0.55, 0.45], MatchOutcome.SideA),
        };
        var summary = Scoring.Aggregate(scores);
        Assert.Equal(3, summary.Counted);
        Assert.Equal(2.0 / 3.0, summary.Accuracy!.Value, precision: 12);
        Assert.True(summary.Brier > 0);
        Assert.True(summary.LogLoss > 0);
        Assert.Equal(3, summary.Calibration.Sum(bucket => bucket.Count));
        Assert.Equal("0.8\u20130.9", Scoring.ProbabilityBucket(0.8).Label);
        Assert.Equal("0.9\u20131.0", Scoring.ProbabilityBucket(1).Label);
    }

    private static ForecastScore ScoreOf(double[] probabilities, MatchOutcome actual)
    {
        var distribution = new OutcomeDistribution(
            Sport.Cricket,
            [
                new OutcomeProbability("side_a", probabilities[0]),
                new OutcomeProbability("side_b", probabilities[1]),
            ]);
        var scored = Scoring.Score(distribution, actual)!.Value;
        return new ForecastScore(Guid.NewGuid(), Guid.NewGuid(), "m", Sport.Cricket, Guid.NewGuid(), "baseline", distribution, actual, scored.Brier, scored.LogLoss, scored.Correct, DateTimeOffset.UnixEpoch);
    }
}

public sealed class BaselineTests
{
    [Fact]
    public void Equal_ratings_split_a_chess_draw_mass()
    {
        var features = SampleFeatures(Sport.Chess, 1500, 80, 1500, 80);
        var distribution = BaselinePredictor.Predict(features);
        Assert.Equal(1, distribution.ToArray().Sum(), precision: 9);
        Assert.Equal(BaselinePredictor.ChessDrawMass, distribution.ProbabilityOf("draw"), precision: 6);
        Assert.Equal(distribution.ProbabilityOf("side_a"), distribution.ProbabilityOf("side_b"), precision: 6);
    }

    [Fact]
    public void Cricket_baseline_is_the_expected_score_only()
    {
        var features = SampleFeatures(Sport.Cricket, 1600, 50, 1450, 70) with { Colour = PieceColour.NotApplicable, Home = HomeAdvantage.SideA };
        var distribution = BaselinePredictor.Predict(features);
        Assert.Equal(2, distribution.Outcomes.Count);
        Assert.Equal(Glicko2.ExpectedScore(1600, 50, 1450, 70), distribution.ProbabilityOf("side_a"), precision: 9);
        Assert.DoesNotContain(distribution.Outcomes, outcome => outcome.Id == "draw");
    }

    [Fact]
    public void Baseline_ignores_form()
    {
        var calm = SampleFeatures(Sport.Cricket, 1550, 60, 1550, 60) with { Colour = PieceColour.NotApplicable };
        var hot = calm with { SideA = calm.SideA with { Form = 0.9 }, SideB = calm.SideB with { Form = 0.1 } };
        Assert.Equal(BaselinePredictor.Predict(calm).ProbabilityOf("side_a"), BaselinePredictor.Predict(hot).ProbabilityOf("side_a"), precision: 9);
    }

    internal static MatchFeatures SampleFeatures(Sport sport, double ratingA, double rdA, double ratingB, double rdB) => new(
        sport,
        new SideState("a", ratingA, rdA, 0.06, 0.5),
        new SideState("b", ratingB, rdB, 0.06, 0.5),
        sport == Sport.Cricket ? HomeAdvantage.Neutral : HomeAdvantage.Neutral,
        sport == Sport.Chess ? PieceColour.SideAWhite : PieceColour.NotApplicable);
}

public sealed class LockingTests
{
    [Fact]
    public void Rejects_a_forecast_at_or_after_the_start()
    {
        var now = new DateTimeOffset(2026, 11, 16, 12, 0, 0, TimeSpan.Zero);
        Assert.Throws<ForecastRejectedException>(() => LockRules.EnsureBeforeStart(now, now));
        Assert.Throws<ForecastRejectedException>(() => LockRules.EnsureBeforeStart(now, now.AddMinutes(-1)));
        LockRules.EnsureBeforeStart(now, now.AddMinutes(1));
    }

    [Fact]
    public async Task Second_lock_returns_the_original_probabilities()
    {
        var database = Database();
        var clock = new FixedClock(new DateTimeOffset(2026, 11, 16, 12, 0, 0, TimeSpan.Zero));
        var service = new ForecastService(database, database, new StubPredictor(ChessDraw()), database, database, clock);
        var first = await service.LockAsync(Request(1600, 1500, clock.UtcNow.AddDays(2)), CancellationToken.None);
        var second = await service.LockAsync(Request(1900, 1200, clock.UtcNow.AddDays(2)), CancellationToken.None);
        Assert.False(first.AlreadyLocked);
        Assert.True(second.AlreadyLocked);
        Assert.Equal(first.Forecast.Id, second.Forecast.Id);
        Assert.Equal(first.Forecast.Distribution.ProbabilityOf("side_a"), second.Forecast.Distribution.ProbabilityOf("side_a"), precision: 9);
        Assert.Equal(0, database.ScoreCount);
    }

    [Fact]
    public async Task After_the_start_is_rejected_and_nothing_is_stored()
    {
        var database = Database();
        var clock = new FixedClock(new DateTimeOffset(2026, 11, 16, 12, 0, 0, TimeSpan.Zero));
        var service = new ForecastService(database, database, new StubPredictor(ChessDraw()), database, database, clock);
        var exception = await Assert.ThrowsAsync<ForecastRejectedException>(() =>
            service.LockAsync(Request(1600, 1500, clock.UtcNow.AddMinutes(-5)), CancellationToken.None));
        Assert.Equal(ForecastRejection.AfterStart, exception.Reason);
        Assert.Null(await ((IForecastStore)database).GetAsync(Guid.NewGuid(), CancellationToken.None));
        Assert.Empty(await database.ListByMatchAsync("match-1", CancellationToken.None));
    }

    [Fact]
    public async Task A_training_match_id_cannot_be_locked()
    {
        var database = Database();
        database.AddTrainingMatch("chess-001");
        var clock = new FixedClock(new DateTimeOffset(2026, 11, 16, 12, 0, 0, TimeSpan.Zero));
        var service = new ForecastService(database, database, new StubPredictor(ChessDraw()), database, database, clock);
        var exception = await Assert.ThrowsAsync<ForecastRejectedException>(() =>
            service.LockAsync(Request(1600, 1500, clock.UtcNow.AddDays(1)) with { MatchId = "chess-001" }, CancellationToken.None));
        Assert.Equal(ForecastRejection.TrainingRow, exception.Reason);
    }

    private static InMemoryForecastDatabase Database()
    {
        var database = new InMemoryForecastDatabase();
        database.SeedDefaults();
        return database;
    }

    private static ForecastRequest Request(double ratingA, double ratingB, DateTimeOffset startsAt) => new(
        "match-1",
        Sport.Chess,
        startsAt,
        new SideState("a", ratingA, 70, 0.06, 0.5),
        new SideState("b", ratingB, 70, 0.06, 0.5),
        null,
        null,
        HomeAdvantage.Neutral,
        PieceColour.SideAWhite);

    private static OutcomeDistribution ChessDraw() =>
        OutcomeDistribution.FromLabelMap(Sport.Chess, new Dictionary<string, double> { ["side_a"] = 0.2, ["draw"] = 0.6, ["side_b"] = 0.2 });
}

public sealed class PromotionTests
{
    [Fact]
    public void Both_metrics_must_clear_the_margin_and_the_sample()
    {
        var champion = Model(Sport.Chess, ModelRole.Champion);
        var challenger = Model(Sport.Chess, ModelRole.Challenger);
        var policy = new PromotionPolicy(4, 0.01, 0.02);
        var now = DateTimeOffset.UnixEpoch;
        var shortSample = PromotionRules.Evaluate(champion, challenger, Pairs(3, 0.05, 0.05), policy, now);
        Assert.False(shortSample.Promoted);
        Assert.Contains("minimum", shortSample.Reason, StringComparison.OrdinalIgnoreCase);

        var brierOnly = PromotionRules.Evaluate(champion, challenger, Pairs(4, 0.05, 0.001), policy, now);
        Assert.False(brierOnly.Promoted);
        Assert.Contains("Log loss", brierOnly.Reason);

        var both = PromotionRules.Evaluate(champion, challenger, Pairs(4, 0.02, 0.03), policy, now);
        Assert.True(both.Promoted);
        Assert.Equal(4, both.SampleSize);
    }

    [Fact]
    public async Task A_promotion_is_recorded_and_swaps_the_roles()
    {
        var database = new InMemoryForecastDatabase();
        var champion = database.AddModel(Sport.Cricket, "baseline-glicko2", "1.0.0", ModelKind.Baseline, ModelRole.Champion);
        var challenger = database.AddModel(Sport.Cricket, "mlnet-sdca", "0.1.0", ModelKind.MlNet, ModelRole.Challenger);
        var first = Guid.NewGuid();
        var second = Guid.NewGuid();
        await database.ApplyAsync("m-1",
        [
            Score(first, champion, 0.40, 0.70),
            Score(first, challenger, 0.30, 0.60),
            Score(second, champion, 0.40, 0.70),
            Score(second, challenger, 0.30, 0.60),
        ], CancellationToken.None);

        var service = new PromotionService(database, database, new FixedClock(DateTimeOffset.UnixEpoch), new PromotionPolicy(2, 0.05, 0.05));
        var decision = await service.DecideAsync(Sport.Cricket, CancellationToken.None);
        Assert.True(decision.Promoted);
        Assert.Equal(ModelRole.Champion, database.GetModel(challenger.Id)!.Role);
        Assert.Equal(ModelRole.Retired, database.GetModel(champion.Id)!.Role);
        Assert.Single(await database.ListDecisionsAsync(Sport.Cricket, CancellationToken.None));
    }

    [Fact]
    public async Task A_refusal_is_recorded_and_the_champion_stays()
    {
        var database = new InMemoryForecastDatabase();
        var champion = database.AddModel(Sport.Chess, "baseline-glicko2", "1.0.0", ModelKind.Baseline, ModelRole.Champion);
        database.AddModel(Sport.Chess, "mlnet-sdca", "0.1.0", ModelKind.MlNet, ModelRole.Challenger);
        var service = new PromotionService(database, database, new FixedClock(DateTimeOffset.UnixEpoch), new PromotionPolicy(30, 0.005, 0.01));
        var decision = await service.DecideAsync(Sport.Chess, CancellationToken.None);
        Assert.False(decision.Promoted);
        Assert.Equal(ModelRole.Champion, database.GetModel(champion.Id)!.Role);
        Assert.Single(await database.ListDecisionsAsync(Sport.Chess, CancellationToken.None));
    }

    private static ModelVersion Model(Sport sport, ModelRole role) => new()
    {
        Id = Guid.NewGuid(),
        Sport = sport,
        Name = role.ToString(),
        Version = "1",
        Kind = role == ModelRole.Champion ? ModelKind.Baseline : ModelKind.MlNet,
        Role = role,
        CreatedAt = DateTimeOffset.UnixEpoch,
    };

    private static IReadOnlyList<PairedScore> Pairs(int count, double brierGain, double logGain) =>
        Enumerable.Range(0, count).Select(_ => new PairedScore(0.50, 0.70, 0.50 - brierGain, 0.70 - logGain)).ToList();

    private static ForecastScore Score(Guid forecastId, ModelVersion model, double brier, double logLoss)
    {
        var distribution = OutcomeDistribution.FromLabelMap(model.Sport, model.Sport == Sport.Chess
            ? new Dictionary<string, double> { ["side_a"] = 0.5, ["draw"] = 0.2, ["side_b"] = 0.3 }
            : new Dictionary<string, double> { ["side_a"] = 0.6, ["side_b"] = 0.4 });
        return new ForecastScore(Guid.NewGuid(), forecastId, forecastId.ToString(), model.Sport, model.Id, model.Name, distribution, MatchOutcome.SideA, brier, logLoss, true, DateTimeOffset.UnixEpoch);
    }
}
