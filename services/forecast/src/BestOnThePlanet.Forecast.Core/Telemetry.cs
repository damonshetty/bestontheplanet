using System.Diagnostics;
using System.Diagnostics.Metrics;

namespace BestOnThePlanet.Forecast.Core;

/// <summary>
/// Process-local meters and traces. OpenTelemetry exports them. Application Insights is not
/// configured unless a connection string is supplied at runtime, and none is committed.
/// </summary>
public static class ForecastTelemetry
{
    public const string ActivitySourceName = "BestOnThePlanet.Forecast";
    public const string MeterName = "BestOnThePlanet.Forecast";

    public static readonly ActivitySource Activity = new(ActivitySourceName);
    public static readonly Meter Meter = new(MeterName, "0.1.0");

    public static readonly Counter<long> ForecastsLocked = Meter.CreateCounter<long>(
        "forecasts.locked",
        description: "Forecasts locked before the match started.");

    public static readonly Counter<long> ForecastsRejected = Meter.CreateCounter<long>(
        "forecasts.rejected",
        description: "Forecast requests refused, including those made after the start.");

    public static readonly Counter<long> ResultsScored = Meter.CreateCounter<long>(
        "results.scored",
        description: "Result messages that wrote at least one new score.");

    public static readonly Counter<long> ResultsDuplicate = Meter.CreateCounter<long>(
        "results.duplicate",
        description: "Result messages that did not write a new score.");

    public static readonly Counter<long> MessagesAbandoned = Meter.CreateCounter<long>(
        "messages.abandoned",
        description: "Messages abandoned so the broker can dead-letter them after max delivery.");

    public static readonly Counter<long> PromotionsDecided = Meter.CreateCounter<long>(
        "promotions.decided",
        description: "Champion or challenger decisions recorded.");
}
