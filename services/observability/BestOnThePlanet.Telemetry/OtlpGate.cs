using System.Net;

namespace BestOnThePlanet.Telemetry;

/// <summary>
/// Tracing stays off until a collector on this machine is named.
/// A public host, an Azure host, or a URL with a password is ignored.
/// </summary>
public static class OtlpGate
{
    public static bool ExportEnabled()
    {
        if (IsOn(Environment.GetEnvironmentVariable("OTEL_SDK_DISABLED"))) return false;
        if (IsOff(Environment.GetEnvironmentVariable("BOTP_OTEL"))) return false;
        var endpoint = Environment.GetEnvironmentVariable("OTEL_EXPORTER_OTLP_ENDPOINT");
        if (string.IsNullOrWhiteSpace(endpoint))
            endpoint = Environment.GetEnvironmentVariable("BOTP_OTLP_ENDPOINT");
        if (string.IsNullOrWhiteSpace(endpoint)) return false;
        if (!Uri.TryCreate(endpoint.Trim(), UriKind.Absolute, out var uri)) return false;
        if (uri.Scheme is not ("http" or "https")) return false;
        if (!string.IsNullOrEmpty(uri.UserInfo)) return false;
        return IsLocalHost(uri.Host);
    }

    public static bool IsLocalHost(string? hostname)
    {
        var host = (hostname ?? "").Trim().Trim('[', ']').ToLowerInvariant();
        if (host.Length == 0) return false;
        if (host.Contains("azure", StringComparison.Ordinal)
            || host.Contains("applicationinsights", StringComparison.Ordinal)
            || host.Contains("visualstudio", StringComparison.Ordinal)
            || host.Contains("monitor.microsoft", StringComparison.Ordinal))
            return false;
        if (host is "localhost" or "127.0.0.1" or "::1" or "host.docker.internal") return true;
        if (IPAddress.TryParse(host, out var ip))
        {
            if (IPAddress.IsLoopback(ip)) return true;
            var bytes = ip.GetAddressBytes();
            if (bytes.Length == 4)
            {
                if (bytes[0] == 10) return true;
                if (bytes[0] == 192 && bytes[1] == 168) return true;
                if (bytes[0] == 172 && bytes[1] >= 16 && bytes[1] <= 31) return true;
            }
            return false;
        }
        return AllowedHost(host);
    }

    /// <summary>
    /// A single word such as "collector" is not treated as local. A DNS search
    /// suffix can send it off the machine. Name it in BOTP_OTLP_ALLOWED_HOSTS
    /// when a compose network needs that name.
    /// </summary>
    static bool AllowedHost(string host)
    {
        var allowed = Environment.GetEnvironmentVariable("BOTP_OTLP_ALLOWED_HOSTS");
        if (string.IsNullOrWhiteSpace(allowed)) return false;
        foreach (var name in allowed.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            if (name.Equals(host, StringComparison.OrdinalIgnoreCase)) return true;
        }
        return false;
    }

    /// <summary>
    /// Azure Monitor stays off unless someone sets BOTP_OTEL_EXPORTER=azure and a real connection string.
    /// Placeholders are refused. No connection string is committed, and no account is created here.
    /// </summary>
    public static string? AzureMonitorConnectionString()
    {
        if (!string.Equals(Environment.GetEnvironmentVariable("BOTP_OTEL_EXPORTER"), "azure", StringComparison.OrdinalIgnoreCase))
            return null;
        var value = Environment.GetEnvironmentVariable("APPLICATIONINSIGHTS_CONNECTION_STRING")?.Trim();
        if (string.IsNullOrEmpty(value)) return null;
        if (value.Contains("placeholder", StringComparison.OrdinalIgnoreCase)
            || value.Contains("changeme", StringComparison.OrdinalIgnoreCase)
            || value.Contains("example", StringComparison.OrdinalIgnoreCase))
            return null;
        return value;
    }

    public static void ApplyTraceParent(HttpRequestMessage request)
    {
        var activity = System.Diagnostics.Activity.Current;
        if (activity?.Id is not { Length: > 0 } parent) return;
        request.Headers.TryAddWithoutValidation("traceparent", parent);
        if (string.IsNullOrEmpty(activity.TraceStateString)) return;
        request.Headers.TryAddWithoutValidation("tracestate", activity.TraceStateString);
    }

    static bool IsOn(string? value)
    {
        var text = (value ?? "").Trim();
        return text.Equals("true", StringComparison.OrdinalIgnoreCase) || text == "1";
    }

    static bool IsOff(string? value)
    {
        var text = (value ?? "").Trim();
        return text.Equals("false", StringComparison.OrdinalIgnoreCase)
            || text == "0"
            || text.Equals("off", StringComparison.OrdinalIgnoreCase);
    }
}
