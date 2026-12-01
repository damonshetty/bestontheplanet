using System.Text.Json.Serialization;
using BestOnThePlanet.Forecast.Api;
using BestOnThePlanet.Forecast.Core;
using BestOnThePlanet.Forecast.Hosting;
using BestOnThePlanet.Forecast.Infrastructure;

var builder = WebApplication.CreateBuilder(args);
builder.AddForecastTelemetry("forecast-api");
builder.Services.AddSingleton<IClock, SystemClock>();
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter(System.Text.Json.JsonNamingPolicy.CamelCase));
});

var testing = builder.Environment.IsEnvironment("Testing");
var snapshotMode = !testing && string.Equals(builder.Configuration["FORECAST_MODE"], "snapshot", StringComparison.OrdinalIgnoreCase);
if (snapshotMode)
{
    builder.Services.AddSingleton(new PublicSnapshotSource(PublicSnapshotFile.Load(builder.Configuration["FORECAST_SNAPSHOT_PATH"])));
}
else
{
    builder.AddForecastServices();
}

builder.Services.AddSingleton(ShowcaseSafetyOptions.ForForecast(builder.Configuration, snapshotMode, testing));

var app = builder.Build();
app.UseShowcaseSafety();
if (snapshotMode)
{
    app.MapPublicForecastApi();
}
else
{
    app.MapForecastHealth();
    app.MapForecastApi();
}

app.Run();

public partial class Program;
