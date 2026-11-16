namespace BestOnThePlanet.Forecast.Core;

/// <summary>
/// Glicko-2 rating deviation, ported from <c>src/lib/scoring/glicko.ts</c>.
/// The one-period update matches Mark Glickman's worked example (tau = 0.5):
/// rating 1464.06, deviation 151.52, sigma 0.05999.
/// The point rating on the public site stays on the Elo update. This service
/// reads rating, deviation and volatility as features. It does not replace the site's recompute.
/// </summary>
public static class Glicko2
{
    public const double Scale = 173.7178;

    public readonly record struct Player(double Rating, double Rd, double Sigma);

    public readonly record struct Game(double Rating, double Rd, double Score, double Weight = 1);

    public static double GPhi(double phi) =>
        1.0 / Math.Sqrt(1.0 + (3.0 * phi * phi) / (Math.PI * Math.PI));

    /// <summary>Maps a rating deviation in Elo points to the shrink factor in (0, 1].</summary>
    public static double UncertaintyShrink(double rd)
    {
        if (!double.IsFinite(rd) || rd <= 0)
        {
            return 1;
        }

        return GPhi(rd / Scale);
    }

    /// <summary>
    /// Symmetric expected score for side A. Glickman's one-sided formula uses only the
    /// opponent's deviation, so the two directions do not sum to 1 when the deviations differ.
    /// Forecasts use g of the combined deviation, which is symmetric and matches the site's shrink.
    /// </summary>
    public static double ExpectedScore(double ratingA, double rdA, double ratingB, double rdB)
    {
        var muA = (ratingA - 1500.0) / Scale;
        var muB = (ratingB - 1500.0) / Scale;
        var phi = Math.Sqrt(Sq(rdA / Scale) + Sq(rdB / Scale));
        var g = GPhi(phi);
        return 1.0 / (1.0 + Math.Exp(-g * (muA - muB)));
    }

    public static Player InflateDeviation(Player player, double periods, double maxRd)
    {
        if (!double.IsFinite(periods) || periods <= 0)
        {
            return player;
        }

        var phi = player.Rd / Scale;
        var next = Math.Sqrt(Sq(phi) + (periods * Sq(player.Sigma))) * Scale;
        return player with { Rd = Math.Min(maxRd, next) };
    }

    public static Player UpdatePeriod(Player player, IReadOnlyList<Game> games, double tau, double minRd = 0, double maxRd = double.PositiveInfinity)
    {
        var weighted = games.Where(game => game.Weight > 0 && double.IsFinite(game.Score)).ToList();
        if (weighted.Count == 0 || tau <= 0)
        {
            return player;
        }

        var mu = (player.Rating - 1500.0) / Scale;
        var phi = player.Rd / Scale;
        var sigma = player.Sigma;
        double vInv = 0;
        double stepSum = 0;
        foreach (var game in weighted)
        {
            var oppMu = (game.Rating - 1500.0) / Scale;
            var oppPhi = game.Rd / Scale;
            var g = GPhi(oppPhi);
            var expected = 1.0 / (1.0 + Math.Exp(-g * (mu - oppMu)));
            vInv += game.Weight * g * g * expected * (1.0 - expected);
            stepSum += game.Weight * g * (game.Score - expected);
        }

        if (vInv <= 0)
        {
            return player;
        }

        var v = 1.0 / vInv;
        var delta = v * stepSum;
        var sigmaPrime = NextVolatility(phi, v, delta, sigma, tau);
        var phiStar = Math.Sqrt(Sq(phi) + Sq(sigmaPrime));
        var phiPrime = 1.0 / Math.Sqrt((1.0 / Sq(phiStar)) + (1.0 / v));
        var muPrime = mu + (Sq(phiPrime) * stepSum);
        var rd = Math.Min(maxRd, Math.Max(minRd, phiPrime * Scale));
        return new Player((muPrime * Scale) + 1500.0, rd, sigmaPrime);
    }

    private static double NextVolatility(double phi, double v, double delta, double sigma, double tau)
    {
        var a = Math.Log(sigma * sigma);
        var tau2 = tau * tau;
        double F(double x)
        {
            var expX = Math.Exp(x);
            var phi2 = phi * phi;
            var numerator = expX * ((delta * delta) - phi2 - v - expX);
            var denominator = 2.0 * Math.Pow(phi2 + v + expX, 2);
            return (numerator / denominator) - ((x - a) / tau2);
        }

        var capitalA = a;
        double capitalB;
        if ((delta * delta) > (phi * phi) + v)
        {
            capitalB = Math.Log((delta * delta) - (phi * phi) - v);
        }
        else
        {
            var k = 1;
            while (F(a - (k * tau)) < 0 && k < 80)
            {
                k += 1;
            }

            capitalB = a - (k * tau);
        }

        var fA = F(capitalA);
        var fB = F(capitalB);
        for (var guard = 0; guard < 80 && Math.Abs(capitalB - capitalA) > 1e-6; guard += 1)
        {
            if (fB == fA)
            {
                break;
            }

            var capitalC = capitalA + (((capitalA - capitalB) * fA) / (fB - fA));
            if (!double.IsFinite(capitalC))
            {
                break;
            }

            var fC = F(capitalC);
            if (fC * fB <= 0)
            {
                capitalA = capitalB;
                fA = fB;
            }
            else
            {
                fA /= 2;
            }

            capitalB = capitalC;
            fB = fC;
        }

        return Math.Exp(capitalA / 2.0);
    }

    private static double Sq(double value) => value * value;
}
