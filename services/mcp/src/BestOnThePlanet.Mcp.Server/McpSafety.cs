using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;

namespace BestOnThePlanet.Mcp.Server;

public sealed class McpSafetyOptions
{
    public bool KillSwitch { get; init; }

    public string? BearerToken { get; init; }

    public bool RequireToken { get; init; }

    public IReadOnlyList<string> AllowedOrigins { get; init; } = Origins;

    public int PerIpLimit { get; init; } = 60;

    public int GlobalLimit { get; init; } = 600;

    public int WindowSeconds { get; init; } = 60;

    public bool TrustIngress { get; init; }

    public TimeProvider Clock { get; init; } = TimeProvider.System;

    public static readonly string[] Origins =
    [
        "https://bestontheplanet.org",
        "https://www.bestontheplanet.org",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:4317",
        "http://127.0.0.1:4317",
    ];

    public const string KillMessage = "The public MCP service is turned off.";

    public static McpSafetyOptions From(IConfiguration configuration)
    {
        var token = configuration["MCP_API_TOKEN"];
        var require = Flag(configuration, "MCP_REQUIRE_TOKEN");
        var origins = Split(First(configuration["MCP_CORS_ORIGINS"], configuration["PUBLIC_CORS_ORIGINS"]));
        return new McpSafetyOptions
        {
            KillSwitch = Flag(configuration, "PUBLIC_KILL_SWITCH") || Flag(configuration, "MCP_KILL_SWITCH"),
            BearerToken = string.IsNullOrWhiteSpace(token) ? null : token.Trim(),
            RequireToken = require,
            AllowedOrigins = origins ?? Origins,
            PerIpLimit = Int(configuration, "MCP_HTTP_RATE_PER_IP", 60),
            GlobalLimit = Int(configuration, "MCP_HTTP_RATE_GLOBAL", 600),
            WindowSeconds = Int(configuration, "MCP_HTTP_RATE_WINDOW_SECONDS", 60),
            TrustIngress = Flag(configuration, "MCP_TRUST_INGRESS"),
        };
    }

    private static bool Flag(IConfiguration configuration, string key)
    {
        var value = configuration[key];
        return value is "true" or "1" or "on" || string.Equals(value, "true", StringComparison.OrdinalIgnoreCase);
    }

    private static int Int(IConfiguration configuration, string key, int fallback) =>
        int.TryParse(configuration[key], out var parsed) && parsed > 0 ? parsed : fallback;

    private static string? First(params string?[] values) => values.FirstOrDefault(value => !string.IsNullOrWhiteSpace(value));

    private static IReadOnlyList<string>? Split(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var origins = raw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        return origins.Length == 0 ? null : origins;
    }
}

public static class McpClientAddress
{
    public static string Resolve(HttpContext context, bool trustIngress)
    {
        var remote = context.Connection.RemoteIpAddress;
        if (remote is null) return "unknown";
        if (remote.IsIPv4MappedToIPv6) remote = remote.MapToIPv4();
        if (!trustIngress || !IsPrivate(remote)) return remote.ToString();
        var header = context.Request.Headers["X-Forwarded-For"].ToString();
        if (string.IsNullOrWhiteSpace(header)) return remote.ToString();
        var first = header.Split(',')[0].Trim().TrimStart('[').TrimEnd(']');
        if (!IPAddress.TryParse(first, out var parsed)) return remote.ToString();
        if (parsed.IsIPv4MappedToIPv6) parsed = parsed.MapToIPv4();
        return parsed.ToString();
    }

    public static bool IsPrivate(IPAddress address)
    {
        if (IPAddress.IsLoopback(address)) return true;
        if (address.AddressFamily != AddressFamily.InterNetwork) return false;
        var bytes = address.GetAddressBytes();
        if (bytes[0] == 10) return true;
        if (bytes[0] == 172 && bytes[1] is >= 16 and <= 31) return true;
        if (bytes[0] == 192 && bytes[1] == 168) return true;
        return bytes[0] == 100 && bytes[1] is >= 64 and <= 127;
    }
}

public static class McpBearer
{
    public static bool Matches(HttpRequest request, string? expected)
    {
        if (string.IsNullOrEmpty(expected)) return false;
        if (!request.Headers.TryGetValue("Authorization", out var header)) return false;
        var text = header.ToString().Trim();
        const string scheme = "Bearer ";
        if (!text.StartsWith(scheme, StringComparison.OrdinalIgnoreCase)) return false;
        var presented = text[scheme.Length..].Trim();
        if (presented.Length == 0 || presented.Contains(' ') || presented.Contains(',')) return false;
        var left = SHA256.HashData(Encoding.UTF8.GetBytes(expected));
        var right = SHA256.HashData(Encoding.UTF8.GetBytes(presented));
        return CryptographicOperations.FixedTimeEquals(left, right);
    }
}

public sealed class McpWindowLimiter(TimeProvider clock)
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
            if (ipWait > 0 || globalWait > 0) return Math.Max(ipWait, globalWait);
            Enqueue("ip:" + ip, now);
            Enqueue("global", now);
            return 0;
        }
    }

    private int Wait(string key, int limit, TimeSpan window, long now)
    {
        var queue = QueueFor(key);
        var cutoff = now - (long)window.TotalMilliseconds;
        while (queue.Count > 0 && queue.Peek() <= cutoff) queue.Dequeue();
        if (queue.Count < limit) return 0;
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
}

public static class McpSafetyApplication
{
    public static void UseMcpSafety(this WebApplication app)
    {
        var options = app.Services.GetRequiredService<McpSafetyOptions>();
        var limiter = new McpWindowLimiter(options.Clock);
        app.Use(async (context, next) =>
        {
            context.Response.Headers["X-Robots-Tag"] = "noindex, nofollow";
            if (context.Request.ContentLength is long length && length > 64 * 1024)
            {
                context.Response.StatusCode = StatusCodes.Status413PayloadTooLarge;
                await context.Response.WriteAsJsonAsync(new { error = "The request body is too large." });
                return;
            }

            var bodyLimit = context.Features.Get<Microsoft.AspNetCore.Http.Features.IHttpMaxRequestBodySizeFeature>();
            if (bodyLimit is { IsReadOnly: false })
                bodyLimit.MaxRequestBodySize = 64 * 1024;

            if (HttpMethods.IsGet(context.Request.Method) && string.Equals(context.Request.Path.Value, "/robots.txt", StringComparison.OrdinalIgnoreCase))
            {
                context.Response.ContentType = "text/plain; charset=utf-8";
                await context.Response.WriteAsync("User-agent: *\nDisallow: /\n");
                return;
            }

            var origin = context.Request.Headers.Origin.ToString();
            var allowed = origin.Length > 0 && options.AllowedOrigins.Contains(origin, StringComparer.Ordinal);
            if (allowed)
            {
                context.Response.Headers.AccessControlAllowOrigin = origin;
                context.Response.Headers.Vary = "Origin";
                context.Response.Headers.AccessControlAllowMethods = "GET, POST, OPTIONS";
                context.Response.Headers.AccessControlAllowHeaders = "Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id";
            }

            if (HttpMethods.IsOptions(context.Request.Method))
            {
                context.Response.StatusCode = allowed ? StatusCodes.Status204NoContent : StatusCodes.Status403Forbidden;
                return;
            }

            var path = context.Request.Path.Value ?? "";
            if (path.Equals("/health", StringComparison.OrdinalIgnoreCase))
            {
                await next();
                return;
            }

            if (options.KillSwitch)
            {
                context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
                await context.Response.WriteAsJsonAsync(new { error = McpSafetyOptions.KillMessage, status = 503 });
                return;
            }

            var retry = limiter.TryAcquire(
                McpClientAddress.Resolve(context, options.TrustIngress),
                options.PerIpLimit,
                options.GlobalLimit,
                TimeSpan.FromSeconds(options.WindowSeconds));
            if (retry > 0)
            {
                context.Response.StatusCode = StatusCodes.Status429TooManyRequests;
                context.Response.Headers.RetryAfter = retry.ToString(System.Globalization.CultureInfo.InvariantCulture);
                await context.Response.WriteAsJsonAsync(new { error = "Too many requests.", retryAfterSeconds = retry });
                return;
            }

            if (options.RequireToken && !McpBearer.Matches(context.Request, options.BearerToken))
            {
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                context.Response.Headers.WWWAuthenticate = "Bearer";
                await context.Response.WriteAsJsonAsync(new { error = "A bearer token is required." });
                return;
            }

            await next();
        });
    }
}
