using Azure.Messaging.ServiceBus;
using BestOnThePlanet.Forecast.Core;
using BestOnThePlanet.Forecast.Infrastructure;
using Microsoft.Extensions.Options;

namespace BestOnThePlanet.Forecast.Worker;

public sealed class ServiceBusOptions
{
    public const string Section = "ServiceBus";

    public string ConnectionString { get; set; } = "";

    public string QueueName { get; set; } = "match-results";
}

public sealed class ResultProcessor(
    IServiceScopeFactory scopes,
    IOptions<ServiceBusOptions> options,
    BootstrapGate gate,
    ILogger<ResultProcessor> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await gate.Ready.WaitAsync(stoppingToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger.LogError(exception, "The worker will not consume results because storage did not start.");
            return;
        }

        var settings = options.Value;
        var connection = First(Environment.GetEnvironmentVariable("FORECAST_BUS_CONNECTION_STRING"), settings.ConnectionString);
        if (string.IsNullOrWhiteSpace(connection))
        {
            logger.LogWarning("No Service Bus connection string is set. The worker is idle. Set FORECAST_BUS_CONNECTION_STRING for the emulator.");
            await Task.Delay(Timeout.Infinite, stoppingToken);
            return;
        }

        var queue = First(Environment.GetEnvironmentVariable("FORECAST_BUS_QUEUE"), settings.QueueName) ?? "match-results";
        await using var client = new ServiceBusClient(connection);
        var processor = client.CreateProcessor(queue, new ServiceBusProcessorOptions
        {
            AutoCompleteMessages = false,
            MaxConcurrentCalls = 1,
            PrefetchCount = 0,
        });
        processor.ProcessMessageAsync += args => OnMessageAsync(args, scopes);
        processor.ProcessErrorAsync += args =>
        {
            logger.LogError(args.Exception, "Service Bus processor error on {Entity}", args.EntityPath);
            return Task.CompletedTask;
        };

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await processor.StartProcessingAsync(stoppingToken);
                logger.LogInformation("Consuming {Queue}. Invalid messages are abandoned and dead-lettered by the broker after max delivery.", queue);
                break;
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                logger.LogWarning(exception, "Service Bus is not ready. Retrying.");
                await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
            }
        }

        try
        {
            await Task.Delay(Timeout.Infinite, stoppingToken);
        }
        catch (OperationCanceledException)
        {
            // The host is stopping.
        }

        await processor.StopProcessingAsync(CancellationToken.None);
    }

    internal static async Task OnMessageAsync(ProcessMessageEventArgs args, IServiceScopeFactory scopes)
    {
        using var scope = scopes.CreateScope();
        var scoring = scope.ServiceProvider.GetRequiredService<ResultScoringService>();
        var handling = await scoring.HandleAsync(args.Message.MessageId, args.Message.Body.ToString(), args.CancellationToken);
        if (handling.Disposition == MessageDisposition.Complete)
        {
            await args.CompleteMessageAsync(args.Message, args.CancellationToken);
            return;
        }

        await args.AbandonMessageAsync(args.Message, cancellationToken: args.CancellationToken);
    }

    private static string? First(params string?[] values) =>
        values.FirstOrDefault(value => !string.IsNullOrWhiteSpace(value));
}
