namespace BestOnThePlanet.Forecast.Core;

/// <summary>
/// Champion baseline. The only signal is the Glicko-2 expected score.
/// Chess turns that score into win/draw/loss with a fixed draw mass that shrinks as the rating gap grows.
/// The draw mass is a constant, not a fitted parameter. Form, home and colour are ignored on purpose,
/// so a later model has to beat this rating-only forecast on the same locked matches.
/// </summary>
public static class BaselinePredictor
{
    /// <summary>Draw probability when the expected score is 0.5. It falls to 0 as the score approaches 0 or 1.</summary>
    public const double ChessDrawMass = 0.32;

    public static OutcomeDistribution Predict(MatchFeatures features)
    {
        var expected = Glicko2.ExpectedScore(
            features.SideA.Rating,
            features.SideA.Rd,
            features.SideB.Rating,
            features.SideB.Rd);
        return FromExpectedScore(features.Sport, expected);
    }

    public static OutcomeDistribution FromExpectedScore(Sport sport, double expectedA)
    {
        expectedA = Math.Clamp(expectedA, 1e-6, 1 - 1e-6);
        if (sport == Sport.Cricket)
        {
            return OutcomeDistribution.FromLabelMap(sport, new Dictionary<string, double>
            {
                ["side_a"] = expectedA,
                ["side_b"] = 1 - expectedA,
            });
        }

        var gap = Math.Abs((2 * expectedA) - 1);
        var draw = ChessDrawMass * (1 - gap);
        var sideA = expectedA - (0.5 * draw);
        var sideB = (1 - expectedA) - (0.5 * draw);
        return OutcomeDistribution.FromLabelMap(sport, new Dictionary<string, double>
        {
            ["side_a"] = Math.Max(0, sideA),
            ["draw"] = Math.Max(0, draw),
            ["side_b"] = Math.Max(0, sideB),
        });
    }
}
