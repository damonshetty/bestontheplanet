using BestOnThePlanet.Mcp.Core;
using BestOnThePlanet.ServiceDefaults;
using ModelContextProtocol.AspNetCore;

namespace BestOnThePlanet.Mcp.Server;

public partial class Program
{
    public static async Task Main(string[] args)
    {
        if (args.Contains("--check-normalisation"))
        {
            Environment.Exit(TextSafety.ContainerNormalisationHolds() ? 0 : 1);
        }

        if (args.Contains("--http")) await RunHttpAsync(args);
        else await RunStdioAsync(args);
    }

    private static async Task RunStdioAsync(string[] args)
    {
        var builder = Host.CreateApplicationBuilder(args);
        builder.Logging.ClearProviders();
        builder.Logging.AddConsole(options => options.LogToStandardErrorThreshold = LogLevel.Trace);
        builder.AddBotpTelemetry("bestontheplanet-mcp");
        AddRankings(builder.Services, builder.Configuration);
        builder.Services.AddMcpServer()
            .WithStdioServerTransport()
            .WithTools<RankingTools>()
            .WithTools<ForecastTools>();
        await builder.Build().RunAsync();
    }

    private static async Task RunHttpAsync(string[] args)
    {
        var builder = WebApplication.CreateBuilder(args);
        builder.Logging.ClearProviders();
        builder.Logging.AddConsole(options => options.LogToStandardErrorThreshold = LogLevel.Trace);
        var bind = Environment.GetEnvironmentVariable("MCP_HTTP_BIND") ?? "127.0.0.1";
        if (bind is not ("127.0.0.1" or "localhost" or "::1" or "0.0.0.0"))
            throw new InvalidOperationException("The HTTP listener only binds to loopback, or to 0.0.0.0 for the local compose file.");
        var allowedHosts = Environment.GetEnvironmentVariable("MCP_ALLOWED_HOSTS");
        if (!string.IsNullOrWhiteSpace(allowedHosts))
            builder.WebHost.UseSetting("AllowedHosts", LoopbackHosts.Ensure(allowedHosts));
        var port = Environment.GetEnvironmentVariable("MCP_HTTP_PORT")
            ?? builder.Configuration["Mcp:HttpPort"]
            ?? "5090";
        builder.WebHost.UseUrls($"http://{bind}:{port}");
        builder.AddBotpTelemetry("bestontheplanet-mcp");
        AddRankings(builder.Services, builder.Configuration);
        builder.Services.AddMcpServer()
            .WithHttpTransport(options => options.SessionMode = HttpServerSessionMode.Stateless)
            .WithTools<RankingTools>()
            .WithTools<ForecastTools>();

        var app = builder.Build();
        app.UseMcpSafety();
        app.MapGet("/health", (RankingService rankings) => Results.Json(rankings.Health()));
        app.MapMcp("/mcp");
        await app.RunAsync();
    }

    private static void AddRankings(IServiceCollection services, IConfiguration configuration)
    {
        var options = RagOptions.Resolve(key => configuration[key]);
        var release = PromptManifest.LoadActive();
        release.RequireShippingGuardrails();
        Console.Error.WriteLine("ask.prompt version=" + release.Id + " model=" + release.Settings.ModelId + " promptSha256=" + release.PromptSha256);
        var limit = ReadInt(configuration, "Mcp:RateLimit", "MCP_RATE_LIMIT", 30);
        var windowSeconds = ReadInt(configuration, "Mcp:RateWindowSeconds", "MCP_RATE_WINDOW_SECONDS", 10);
        services.AddSingleton(release);
        services.AddSingleton(Catalogue.Load());
        services.AddSingleton(options);
        services.AddSingleton(Answerers.Create(options, release));
        services.AddSingleton(new RateLimiter(limit, TimeSpan.FromSeconds(windowSeconds), TimeProvider.System));
        services.AddSingleton(provider => new RankingService(
            provider.GetRequiredService<Catalogue>(),
            provider.GetRequiredService<IRankingAnswerer>(),
            provider.GetRequiredService<RateLimiter>(),
            provider.GetRequiredService<RagOptions>().RequestsAzure ? "azure-openai" : "mock",
            ForecastLibrary.LoadOrEmpty(),
            provider.GetRequiredService<PromptRelease>()));
        services.AddSingleton(McpSafetyOptions.From(configuration));
    }

    private static int ReadInt(IConfiguration configuration, string key, string env, int fallback)
    {
        var raw = Environment.GetEnvironmentVariable(env) ?? configuration[key];
        return int.TryParse(raw, out var parsed) && parsed > 0 ? parsed : fallback;
    }
}
