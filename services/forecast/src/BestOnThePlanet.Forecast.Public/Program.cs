using BestOnThePlanet.Forecast.Core;
using BestOnThePlanet.Forecast.Hosting;
using BestOnThePlanet.ServiceDefaults;
using BestOnThePlanet.Telemetry;

var builder = WebApplication.CreateBuilder(args);
builder.AddBotpTelemetry("bestontheplanet-forecast");
builder.Logging.AddConsole();
var snapshot = PublicSnapshotFile.Load(builder.Configuration["FORECAST_SNAPSHOT_PATH"]);
builder.Services.AddSingleton(new PublicSnapshotSource(snapshot));
if (string.Equals(builder.Configuration["FORECAST_SNAPSHOT_RELOAD"], "github", StringComparison.Ordinal))
{
    builder.Services.AddHostedService<GitHubSnapshotReloadService>();
}

builder.Services.AddSingleton(ShowcaseSafetyOptions.ForForecast(builder.Configuration, snapshotMode: true, testing: false));

var app = builder.Build();
app.Use(async (context, next) =>
{
    var parent = context.Request.Headers["traceparent"].ToString();
    using var activity = ForecastTrace.Continue(string.IsNullOrWhiteSpace(parent) ? null : parent);
    await next();
});
app.UseShowcaseSafety();
app.MapPublicForecastApi();
app.Run();
