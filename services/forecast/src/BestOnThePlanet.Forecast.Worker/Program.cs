using BestOnThePlanet.Forecast.Core;
using BestOnThePlanet.Forecast.Infrastructure;
using BestOnThePlanet.Forecast.Worker;

if (args.Length > 0)
{
    return await WorkerCommands.RunAsync(args);
}

var builder = WebApplication.CreateBuilder(args);
builder.AddForecastTelemetry("forecast-worker");
builder.Services.AddSingleton<IClock, SystemClock>();
builder.AddForecastServices();
builder.Services.Configure<ServiceBusOptions>(builder.Configuration.GetSection(ServiceBusOptions.Section));
builder.Services.AddHostedService<ResultProcessor>();

var app = builder.Build();
app.MapForecastHealth();
app.Run();
return 0;
