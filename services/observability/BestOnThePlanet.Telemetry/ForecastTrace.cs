using System.Diagnostics;

namespace BestOnThePlanet.Telemetry;

public static class ForecastTrace
{
    public const string SourceName = "BestOnThePlanet.Forecast";
    public static readonly ActivitySource Source = new(SourceName);

    public static Activity? Continue(string? traceParent)
    {
        if (ActivityContext.TryParse(traceParent, null, out var parent) && parent != default)
            return Source.StartActivity("forecast.request", ActivityKind.Server, parent);
        return Source.StartActivity("forecast.request", ActivityKind.Server);
    }
}
