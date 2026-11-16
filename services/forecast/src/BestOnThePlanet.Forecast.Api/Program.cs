using System.Text.Json.Serialization;
using BestOnThePlanet.Forecast.Api;
using BestOnThePlanet.Forecast.Core;
using BestOnThePlanet.Forecast.Infrastructure;

var builder = WebApplication.CreateBuilder(args);
builder.AddForecastTelemetry("forecast-api");
builder.Services.AddSingleton<IClock, SystemClock>();
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter(System.Text.Json.JsonNamingPolicy.CamelCase));
});
builder.AddForecastServices();

var app = builder.Build();
app.MapForecastHealth();
app.MapForecastApi();
app.Run();

public partial class Program;
