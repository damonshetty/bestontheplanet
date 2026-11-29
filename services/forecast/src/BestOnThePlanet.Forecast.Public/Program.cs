using BestOnThePlanet.Forecast.Core;
using BestOnThePlanet.Forecast.Hosting;

var builder = WebApplication.CreateBuilder(args);
builder.Logging.AddConsole();
var snapshot = PublicSnapshotFile.Load(builder.Configuration["FORECAST_SNAPSHOT_PATH"]);
builder.Services.AddSingleton(snapshot);
builder.Services.AddSingleton(ShowcaseSafetyOptions.ForForecast(builder.Configuration, snapshotMode: true, testing: false));

var app = builder.Build();
app.UseShowcaseSafety();
app.MapPublicForecastApi();
app.Run();
