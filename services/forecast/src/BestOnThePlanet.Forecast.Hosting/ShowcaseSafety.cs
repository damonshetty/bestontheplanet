using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace BestOnThePlanet.Forecast.Hosting;

public sealed class ShowcaseSafetyOptions
{
    public bool KillSwitch { get; init; }

    public string KillMessage { get; init; } = "The public service is turned off.";

    public string? BearerToken { get; init; }

    public bool RequireTokenForSensitive { get; init; }

    public bool RequireTokenForAll { get; init; }

    public IReadOnlyList<string> AllowedOrigins { get; init; } = DefaultOrigins;

    public int PerIpLimit { get; init; } = 60;

    public int GlobalLimit { get; init; } = 600;

    public int WindowSeconds { get; init; } = 60;

    public bool TrustIngress { get; init; }

    public TimeProvider Clock { get; init; } = TimeProvider.System;

    public Func<HttpRequest, bool>? IsHealth { get; init; }

    public Func<HttpRequest, bool>? IsSensitive { get; init; }

    public static readonly string[] DefaultOrigins =
    [
        "https://bestontheplanet.org",
        "https://www.bestontheplanet.org",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:4317",
        "http://127.0.0.1:4317",
    ];

    public static ShowcaseSafetyOptions ForForecast(IConfiguration configuration, bool snapshotMode, bool testing)
    {
        if (testing)
        {
            return new ShowcaseSafetyOptions
            {
                PerIpLimit = 10_000,
                GlobalLimit = 10_000,
                WindowSeconds = 60,
                IsSensitive = ForecastSensitive,
            };
        }

        var token = configuration["FORECAST_API_TOKEN"];
        return Bind(
            configuration,
            "FORECAST",
            "The public forecast service is turned off.",
            requireAll: false,
            requireSensitive: snapshotMode || !string.IsNullOrWhiteSpace(token),
            token: string.IsNullOrWhiteSpace(token) ? null : token.Trim(),
            sensitive: ForecastSensitive);
    }

    public static ShowcaseSafetyOptions Bind(
        IConfiguration configuration,
        string prefix,
        string killMessage,
        bool requireAll,
        bool requireSensitive,
        string? token,
        Func<HttpRequest, bool>? sensitive)
    {
        var origins = ParseOrigins(First(configuration[$"{prefix}_CORS_ORIGINS"], configuration["PUBLIC_CORS_ORIGINS"]));
        return new ShowcaseSafetyOptions
        {
            KillSwitch = Flag(configuration, "PUBLIC_KILL_SWITCH") || Flag(configuration, $"{prefix}_KILL_SWITCH"),
            KillMessage = killMessage,
            BearerToken = token,
            RequireTokenForAll = requireAll,
            RequireTokenForSensitive = requireSensitive,
            AllowedOrigins = origins ?? DefaultOrigins,
            PerIpLimit = Int(configuration, $"{prefix}_RATE_PER_IP", prefix == "MCP" ? 60 : 60),
            GlobalLimit = Int(configuration, $"{prefix}_RATE_GLOBAL", prefix == "MCP" ? 600 : 600),
            WindowSeconds = Int(configuration, $"{prefix}_RATE_WINDOW_SECONDS", 60),
            TrustIngress = Flag(configuration, $"{prefix}_TRUST_INGRESS"),
            IsSensitive = sensitive,
        };
    }

    public static bool ForecastSensitive(HttpRequest request)
    {
        var path = request.Path.Value ?? "";
        if (path.Equals("/odds", StringComparison.OrdinalIgnoreCase) || path.StartsWith("/odds/", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        if (path.Equals("/evaluation", StringComparison.OrdinalIgnoreCase)
            || path.StartsWith("/admin", StringComparison.OrdinalIgnoreCase)
            || path.StartsWith("/results", StringComparison.OrdinalIgnoreCase)
            || path.StartsWith("/models/promotions", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        return !HttpMethods.IsGet(request.Method) && !HttpMethods.IsHead(request.Method) && !HttpMethods.IsOptions(request.Method);
    }

    public static bool HealthPath(HttpRequest request)
    {
        var path = request.Path.Value ?? "";
        return path.Equals("/health", StringComparison.OrdinalIgnoreCase)
            || path.StartsWith("/health/", StringComparison.OrdinalIgnoreCase);
    }

    private static bool Flag(IConfiguration configuration, string key)
    {
        var value = configuration[key];
        return string.Equals(value, "true", StringComparison.OrdinalIgnoreCase)
            || string.Equals(value, "1", StringComparison.OrdinalIgnoreCase)
            || string.Equals(value, "on", StringComparison.OrdinalIgnoreCase);
    }

    private static int Int(IConfiguration configuration, string key, int fallback)
    {
        var raw = configuration[key];
        return int.TryParse(raw, out var parsed) && parsed > 0 ? parsed : fallback;
    }

    private static string? First(params string?[] values) => values.FirstOrDefault(value => !string.IsNullOrWhiteSpace(value));

    public static IReadOnlyList<string>? ParseOrigins(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return null;
        }

        var origins = raw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        return origins.Length == 0 ? null : origins;
    }
}

public static class ClientAddress
{
    public static string Resolve(HttpContext context, bool trustIngress)
    {
        var remote = context.Connection.RemoteIpAddress;
        if (remote is null)
        {
            return "unknown";
        }

        if (remote.IsIPv4MappedToIPv6)
        {
            remote = remote.MapToIPv4();
        }

        if (!trustIngress || !IsPrivateOrLoopback(remote))
        {
            return remote.ToString();
        }

        var header = context.Request.Headers["X-Forwarded-For"].ToString();
        if (string.IsNullOrWhiteSpace(header))
        {
            return remote.ToString();
        }

        var first = header.Split(',')[0].Trim().TrimStart('[').TrimEnd(']');
        if (!IPAddress.TryParse(first, out var parsed))
        {
            return remote.ToString();
        }

        if (parsed.IsIPv4MappedToIPv6)
        {
            parsed = parsed.MapToIPv4();
        }

        return parsed.ToString();
    }

    public static bool IsPrivateOrLoopback(IPAddress address)
    {
        if (IPAddress.IsLoopback(address))
        {
            return true;
        }

        if (address.AddressFamily != AddressFamily.InterNetwork)
        {
            return false;
        }

        var bytes = address.GetAddressBytes();
        if (bytes[0] == 10)
        {
            return true;
        }

        if (bytes[0] == 172 && bytes[1] is >= 16 and <= 31)
        {
            return true;
        }

        if (bytes[0] == 192 && bytes[1] == 168)
        {
            return true;
        }

        return bytes[0] == 100 && bytes[1] is >= 64 and <= 127;
    }
}

public static class BearerTokens
{
    public static bool Matches(HttpRequest request, string? expected)
    {
        if (string.IsNullOrEmpty(expected))
        {
            return false;
        }

        if (!request.Headers.TryGetValue("Authorization", out var header))
        {
            return false;
        }

        var text = header.ToString().Trim();
        const string scheme = "Bearer ";
        if (!text.StartsWith(scheme, StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        var presented = text[scheme.Length..].Trim();
        if (presented.Length == 0 || presented.Contains(' ') || presented.Contains(','))
        {
            return false;
        }

        var left = SHA256.HashData(Encoding.UTF8.GetBytes(expected));
        var right = SHA256.HashData(Encoding.UTF8.GetBytes(presented));
        return CryptographicOperations.FixedTimeEquals(left, right);
    }
}

/// <summary>Per-key and global sliding windows. A refusal returns the seconds until the oldest hit in that window expires.</summary>
public sealed class DualWindowLimiter(TimeProvider clock)
{
    private readonly object _gate = new();
    private readonly Dictionary<string, Queue<long>> _hits = new(StringComparer.Ordinal);

    public int TryAcquire(string ip, int perIp, int global, TimeSpan window)
    {
        lock (_gate)
        {
            var now = clock.GetUtcNow().ToUnixTimeMilliseconds();
            var ipWait = Wait("ip:" + ip, perIp, window, now);
            var globalWait = Wait("global", global, window, now);
            if (ipWait > 0 || globalWait > 0)
            {
                return Math.Max(ipWait, globalWait);
            }

            Enqueue("ip:" + ip, now);
            Enqueue("global", now);
            return 0;
        }
    }

    private int Wait(string key, int limit, TimeSpan window, long now)
    {
        var queue = QueueFor(key);
        Trim(queue, window, now);
        if (queue.Count < limit)
        {
            return 0;
        }

        var retryMs = queue.Peek() + (long)window.TotalMilliseconds - now;
        return (int)Math.Max(1, Math.Ceiling(retryMs / 1000d));
    }

    private void Enqueue(string key, long now) => QueueFor(key).Enqueue(now);

    private Queue<long> QueueFor(string key)
    {
        if (!_hits.TryGetValue(key, out var queue))
        {
            queue = new Queue<long>();
            _hits[key] = queue;
        }

        return queue;
    }

    private static void Trim(Queue<long> queue, TimeSpan window, long now)
    {
        var cutoff = now - (long)window.TotalMilliseconds;
        while (queue.Count > 0 && queue.Peek() <= cutoff)
        {
            queue.Dequeue();
        }
    }
}

public static class ShowcaseSafetyApplication
{
    public static void UseShowcaseSafety(this WebApplication app)
    {
        var options = app.Services.GetRequiredService<ShowcaseSafetyOptions>();
        var limiter = new DualWindowLimiter(options.Clock);
        app.Use(async (context, next) =>
        {
            context.Response.Headers["X-Robots-Tag"] = "noindex, nofollow";
            if (HttpMethods.IsGet(context.Request.Method) && string.Equals(context.Request.Path.Value, "/robots.txt", StringComparison.OrdinalIgnoreCase))
            {
                context.Response.ContentType = "text/plain; charset=utf-8";
                await context.Response.WriteAsync("User-agent: *\nDisallow: /\n");
                return;
            }

            ApplyCors(context, options);
            if (HttpMethods.IsOptions(context.Request.Method))
            {
                var origin = context.Request.Headers.Origin.ToString();
                context.Response.StatusCode = OriginAllowed(origin, options) ? StatusCodes.Status204NoContent : StatusCodes.Status403Forbidden;
                return;
            }

            var health = options.IsHealth?.Invoke(context.Request) ?? ShowcaseSafetyOptions.HealthPath(context.Request);
            if (health)
            {
                await next();
                return;
            }

            if (options.KillSwitch)
            {
                context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
                await context.Response.WriteAsJsonAsync(new { error = options.KillMessage, status = 503 });
                return;
            }

            var ip = ClientAddress.Resolve(context, options.TrustIngress);
            var retry = limiter.TryAcquire(ip, options.PerIpLimit, options.GlobalLimit, TimeSpan.FromSeconds(options.WindowSeconds));
            if (retry > 0)
            {
                context.Response.StatusCode = StatusCodes.Status429TooManyRequests;
                context.Response.Headers.RetryAfter = retry.ToString(System.Globalization.CultureInfo.InvariantCulture);
                await context.Response.WriteAsJsonAsync(new { error = "Too many requests.", retryAfterSeconds = retry });
                return;
            }

            var sensitive = options.IsSensitive?.Invoke(context.Request) ?? false;
            var needsToken = options.RequireTokenForAll || (options.RequireTokenForSensitive && sensitive);
            if (needsToken && !BearerTokens.Matches(context.Request, options.BearerToken))
            {
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                context.Response.Headers.WWWAuthenticate = "Bearer";
                await context.Response.WriteAsJsonAsync(new { error = "A bearer token is required." });
                return;
            }

            await next();
        });
    }

    private static void ApplyCors(HttpContext context, ShowcaseSafetyOptions options)
    {
        var origin = context.Request.Headers.Origin.ToString();
        if (!OriginAllowed(origin, options))
        {
            return;
        }

        context.Response.Headers.AccessControlAllowOrigin = origin;
        context.Response.Headers.Vary = "Origin";
        context.Response.Headers.AccessControlAllowMethods = "GET, POST, OPTIONS";
        context.Response.Headers.AccessControlAllowHeaders = "Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id";
        context.Response.Headers.AccessControlMaxAge = "600";
    }

    private static bool OriginAllowed(string origin, ShowcaseSafetyOptions options) =>
        origin.Length > 0 && options.AllowedOrigins.Contains(origin, StringComparer.Ordinal);
}

public static class ShowcaseResponses
{
    public static IResult PublicJson(object payload)
    {
        var json = JsonSerializer.Serialize(payload, payload.GetType(), BestOnThePlanet.Forecast.Core.PublicSnapshotFile.JsonOptions);
        if (BestOnThePlanet.Forecast.Core.PublicProjection.ContainsBanned(json))
        {
            return Results.Json(
                new
                {
                    error = "The response was withheld.",
                    disclaimer = BestOnThePlanet.Forecast.Core.PublicCopy.Disclaimer,
                    disclaimerUrl = BestOnThePlanet.Forecast.Core.PublicCopy.DisclaimerUrl,
                },
                statusCode: StatusCodes.Status500InternalServerError);
        }

        return Results.Text(json, "application/json");
    }

    public static IResult ReadOnlyClosed() => Results.Json(
        new { error = "Public snapshot mode is read-only. Locks, results and prices are not accepted." },
        statusCode: StatusCodes.Status403Forbidden);
}
