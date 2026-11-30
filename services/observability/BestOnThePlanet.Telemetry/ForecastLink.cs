namespace BestOnThePlanet.Telemetry;

/// <summary>
/// Sends the current W3C traceparent to the forecast service. The question is not sent.
/// Off unless tracing is on and FORECAST_API_URL is set. A failed call does not change the answer.
/// </summary>
public static class ForecastLink
{
    public static void Notify(string relativeUrl)
    {
        if (!OtlpGate.ExportEnabled()) return;
        var baseUrl = Environment.GetEnvironmentVariable("FORECAST_API_URL");
        if (string.IsNullOrWhiteSpace(baseUrl)) return;
        if (!relativeUrl.StartsWith('/')) return;
        try
        {
            using var client = new HttpClient { Timeout = TimeSpan.FromMilliseconds(800) };
            using var request = new HttpRequestMessage(HttpMethod.Get, baseUrl.TrimEnd('/') + relativeUrl);
            OtlpGate.ApplyTraceParent(request);
            using var response = client.Send(request);
        }
        catch
        {
            // A missing forecast process must not change the tool result.
        }
    }
}
