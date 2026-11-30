namespace BestOnThePlanet.Forecast.Core;

/// <summary>
/// A challenger is promoted only when it beats the champion on both Brier and log loss,
/// by at least the configured margin, on the same locked forecasts, with enough of them.
/// Lower is better for both scores. Every call records a decision, including a refusal.
/// </summary>
public static class PromotionRules
{
    public static PromotionDecision Evaluate(
        ModelVersion champion,
        ModelVersion challenger,
        IReadOnlyList<PairedScore> pairs,
        PromotionPolicy policy,
        DateTimeOffset decidedAt)
    {
        policy = policy.Validated();
        if (champion.Sport != challenger.Sport)
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, "A challenger can only be compared inside one sport.");
        }

        var sample = pairs.Count;
        var championBrier = sample == 0 ? double.NaN : pairs.Average(pair => pair.ChampionBrier);
        var challengerBrier = sample == 0 ? double.NaN : pairs.Average(pair => pair.ChallengerBrier);
        var championLogLoss = sample == 0 ? double.NaN : pairs.Average(pair => pair.ChampionLogLoss);
        var challengerLogLoss = sample == 0 ? double.NaN : pairs.Average(pair => pair.ChallengerLogLoss);
        var brierGain = championBrier - challengerBrier;
        var logGain = championLogLoss - challengerLogLoss;
        var enough = sample >= policy.MinimumSample;
        var brierOk = enough && brierGain >= policy.BrierMargin;
        var logOk = enough && logGain >= policy.LogLossMargin;
        var promoted = brierOk && logOk;
        var reason = promoted
            ? "Challenger beat the champion on Brier and log loss by the required margin, on the shared locked forecasts."
            : !enough
                ? $"Sample {sample} is below the minimum of {policy.MinimumSample}."
                : !brierOk && !logOk
                    ? "Neither Brier nor log loss improved by the required margin."
                    : !brierOk
                        ? "Brier did not improve by the required margin."
                        : "Log loss did not improve by the required margin.";

        return new PromotionDecision(
            Guid.NewGuid(),
            champion.Sport,
            champion.Id,
            challenger.Id,
            champion.Name,
            challenger.Name,
            sample,
            championBrier,
            challengerBrier,
            championLogLoss,
            challengerLogLoss,
            policy.BrierMargin,
            policy.LogLossMargin,
            policy.MinimumSample,
            promoted,
            reason,
            decidedAt);
    }
}
