using Azure.Messaging.ServiceBus;
using BestOnThePlanet.Forecast.Core;
using BestOnThePlanet.Forecast.Infrastructure;

namespace BestOnThePlanet.Forecast.Worker;

public static class WorkerCommands
{
    public static async Task<int> RunAsync(string[] args)
    {
        try
        {
            return args[0] switch
            {
                "generate-fixtures" => await GenerateAsync(Value(args, "--output") ?? "fixtures"),
                "export-snapshot" => await ExportSnapshotAsync(args),
                "backtest" => await BacktestAsync(Value(args, "--history") ?? "fixtures/history.json", Value(args, "--output") ?? "reports", Value(args, "--odds") ?? "fixtures/odds.json"),
                "import-odds" => await ImportOddsAsync(Value(args, "--file") ?? "fixtures/odds.json"),
                "publish-result" => await PublishResultAsync(args),
                "publish-raw" => await PublishRawAsync(Value(args, "--body") ?? ""),
                "dlq" => await DeadLetterAsync(args),
                _ => Unknown(),
            };
        }
        catch (Exception exception)
        {
            Console.Error.WriteLine(exception.Message);
            return 1;
        }
    }

    private static async Task<int> GenerateAsync(string output)
    {
        await SyntheticHistory.WriteFixturesAsync(output, CancellationToken.None);
        Console.WriteLine($"Wrote synthetic fixtures to {output}.");
        return 0;
    }

    private static async Task<int> ExportSnapshotAsync(string[] args)
    {
        var asOfText = Value(args, "--as-of") ?? "2026-11-16T12:00:00Z";
        if (!DateTimeOffset.TryParse(asOfText, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.RoundtripKind, out var asOf))
        {
            Console.Error.WriteLine("--as-of must be a round-trip timestamp.");
            return 1;
        }

        var snapshot = PublicSnapshotBuilder.Build(new SnapshotBuildRequest(
            Value(args, "--history") ?? "fixtures/history.json",
            Value(args, "--backtest") ?? "reports/backtest.json",
            Value(args, "--site-backtest") ?? Path.Combine("..", "..", "data", "backtests", "report.json"),
            asOf));
        var output = AnchorToService(Value(args, "--output") ?? Path.Combine("snapshot", "public.json"));
        await PublicSnapshotBuilder.WriteAsync(snapshot, output, CancellationToken.None);
        var mirror = Value(args, "--mirror");
        if (!string.IsNullOrWhiteSpace(mirror))
        {
            await PublicSnapshotBuilder.WriteAsync(snapshot, AnchorToService(mirror), CancellationToken.None);
        }

        Console.WriteLine($"Wrote {snapshot.Upcoming.Count} upcoming and {snapshot.TrackRecord.Count} scored forecasts to {output}.");
        return 0;
    }

    private static string AnchorToService(string path)
    {
        if (Path.IsPathRooted(path))
        {
            return path;
        }

        foreach (var start in new[] { Directory.GetCurrentDirectory(), AppContext.BaseDirectory })
        {
            for (var dir = new DirectoryInfo(start); dir is not null; dir = dir.Parent)
            {
                if (File.Exists(Path.Combine(dir.FullName, "BestOnThePlanet.Forecast.sln")))
                {
                    return Path.GetFullPath(Path.Combine(dir.FullName, path));
                }
            }
        }

        return Path.GetFullPath(path);
    }

    private static async Task<int> BacktestAsync(string history, string output, string oddsPath)
    {
        var matches = JsonMatchCatalog.Load(history);
        if (matches.Count == 0)
        {
            Console.Error.WriteLine($"No matches in {history}. Run generate-fixtures first.");
            return 1;
        }

        IReadOnlyList<MarketQuote> quotes = [];
        var resolved = ForecastPaths.Resolve(oddsPath);
        if (File.Exists(resolved))
        {
            quotes = OddsFile.Parse(await File.ReadAllTextAsync(resolved));
        }

        var report = new BacktestRunner(new MlNetTrainer(), new SystemClock()).Run(matches, BacktestOptions.Default, history, quotes);
        await BacktestReportWriter.WriteAsync(report, output, CancellationToken.None);
        Console.WriteLine(BacktestReportWriter.ToMarkdown(report));
        return 0;
    }

    private static async Task<int> ImportOddsAsync(string file)
    {
        var resolved = ForecastPaths.Resolve(file);
        if (!File.Exists(resolved))
        {
            Console.Error.WriteLine($"No odds file at {file}.");
            return 1;
        }

        var text = await File.ReadAllTextAsync(resolved);
        var quotes = resolved.EndsWith(".csv", StringComparison.OrdinalIgnoreCase) ? OddsFile.ParseCsv(text) : OddsFile.Parse(text);
        var builder = WebApplication.CreateBuilder();
        builder.AddForecastServices();
        builder.Services.AddSingleton<IClock, SystemClock>();
        var app = builder.Build();
        await app.StartAsync();
        try
        {
            using var scope = app.Services.CreateScope();
            var result = await scope.ServiceProvider.GetRequiredService<OddsService>().ImportAsync(quotes, CancellationToken.None);
            Console.WriteLine($"Locked {result.Locked}, already locked {result.AlreadyLocked}, rejected {result.Rejected.Count}.");
            foreach (var rejection in result.Rejected)
            {
                Console.WriteLine(rejection);
            }

            return 0;
        }
        finally
        {
            await app.StopAsync();
        }
    }

    private static async Task<int> PublishResultAsync(string[] args)
    {
        var matchId = Value(args, "--match-id");
        var sport = Value(args, "--sport");
        var outcome = Value(args, "--outcome");
        if (string.IsNullOrWhiteSpace(matchId) || string.IsNullOrWhiteSpace(sport) || string.IsNullOrWhiteSpace(outcome))
        {
            Console.Error.WriteLine("publish-result needs --match-id, --sport and --outcome.");
            return 1;
        }

        var body = ResultMessageParser.Serialise(ParseMessage(matchId, sport, outcome));
        return await SendAsync(body, Guid.NewGuid().ToString("n"));
    }

    private static Task<int> PublishRawAsync(string body)
    {
        if (string.IsNullOrWhiteSpace(body))
        {
            Console.Error.WriteLine("publish-raw needs --body.");
            return Task.FromResult(1);
        }

        return SendAsync(body, "poison-" + Guid.NewGuid().ToString("n"));
    }

    private static async Task<int> DeadLetterAsync(string[] args)
    {
        if (args.Length < 2 || args[1] is not ("peek" or "replay"))
        {
            Console.Error.WriteLine("dlq needs peek or replay.");
            return 1;
        }

        var (client, queue) = Bus();
        await using var owned = client;
        await using var receiver = client.CreateReceiver(queue, new ServiceBusReceiverOptions
        {
            SubQueue = SubQueue.DeadLetter,
            ReceiveMode = ServiceBusReceiveMode.PeekLock,
        });
        if (args[1] == "peek")
        {
            var peeked = await receiver.PeekMessagesAsync(20);
            if (peeked.Count == 0)
            {
                Console.WriteLine("Dead-letter queue is empty.");
                return 0;
            }

            foreach (var message in peeked)
            {
                Console.WriteLine($"id={message.MessageId} deliveries={message.DeliveryCount} enqueued={message.EnqueuedTime:O}");
                Console.WriteLine(message.Body.ToString());
                Console.WriteLine("---");
            }

            return 0;
        }

        var count = int.TryParse(Value(args, "--count"), out var parsed) ? parsed : 10;
        var received = await receiver.ReceiveMessagesAsync(count, TimeSpan.FromSeconds(5));
        await using var sender = client.CreateSender(queue);
        foreach (var message in received)
        {
            var replay = new ServiceBusMessage(message.Body)
            {
                ContentType = message.ContentType ?? "application/json",
                MessageId = "replay-" + (message.MessageId ?? Guid.NewGuid().ToString("n")),
                ApplicationProperties = { ["replayedFrom"] = message.MessageId ?? "" },
            };
            await sender.SendMessageAsync(replay);
            await receiver.CompleteMessageAsync(message);
            Console.WriteLine($"Replayed {message.MessageId} as {replay.MessageId}.");
        }

        Console.WriteLine($"Replayed {received.Count} message(s).");
        return 0;
    }

    private static async Task<int> SendAsync(string body, string messageId)
    {
        var (client, queue) = Bus();
        await using var owned = client;
        await using var sender = client.CreateSender(queue);
        var message = new ServiceBusMessage(body)
        {
            ContentType = "application/json",
            MessageId = messageId,
        };
        await sender.SendMessageAsync(message);
        Console.WriteLine($"Sent {messageId} to {queue}.");
        return 0;
    }

    private static (ServiceBusClient Client, string Queue) Bus()
    {
        var connection = Environment.GetEnvironmentVariable("FORECAST_BUS_CONNECTION_STRING");
        if (string.IsNullOrWhiteSpace(connection))
        {
            throw new InvalidOperationException("Set FORECAST_BUS_CONNECTION_STRING. The emulator value is in the forecast README.");
        }

        var queue = Environment.GetEnvironmentVariable("FORECAST_BUS_QUEUE");
        if (string.IsNullOrWhiteSpace(queue))
        {
            queue = "match-results";
        }

        return (new ServiceBusClient(connection), queue);
    }

    private static MatchResultMessage ParseMessage(string matchId, string sport, string outcome)
    {
        var body = $"{{\"matchId\":\"{matchId}\",\"sport\":\"{sport}\",\"outcome\":\"{outcome}\"}}";
        if (!ResultMessageParser.TryParse(body, out var message, out var error))
        {
            throw new InvalidOperationException(error);
        }

        return message;
    }

    private static string? Value(string[] args, string name)
    {
        for (var index = 0; index < args.Length - 1; index += 1)
        {
            if (args[index] == name)
            {
                return args[index + 1];
            }
        }

        return null;
    }

    private static int Unknown()
    {
        Console.Error.WriteLine("Commands: generate-fixtures, backtest, import-odds, publish-result, publish-raw, dlq peek, dlq replay.");
        return 1;
    }
}
