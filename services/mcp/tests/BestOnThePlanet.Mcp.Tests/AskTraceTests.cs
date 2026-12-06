using System.Diagnostics;
using BestOnThePlanet.Mcp.Core;
using BestOnThePlanet.Telemetry;

namespace BestOnThePlanet.Mcp.Tests;

public class AskTraceTests
{
    const string Question = "Who is number one in snooker right now?";

    [Fact]
    public void Ask_spans_keep_the_hash_and_drop_the_question()
    {
        var names = new List<string>();
        var tags = new List<(string Name, string Key, string? Value)>();
        var gate = new object();
        using var listener = Listen(
            activity =>
            {
                lock (gate) names.Add(activity.OperationName);
            },
            activity =>
            {
                lock (gate)
                {
                    foreach (var tag in activity.TagObjects)
                        tags.Add((activity.OperationName, tag.Key, tag.Value?.ToString()));
                }
            });

        var service = RankingService.CreateDefault();
        var outcome = service.Dispatch("ask", JsonDefaults.SerializeToElement(new { question = Question }));
        listener.Dispose();
        string[] seenNames;
        (string Name, string Key, string? Value)[] seenTags;
        lock (gate)
        {
            seenNames = names.ToArray();
            seenTags = tags.ToArray();
        }

        Assert.IsType<AskOutcome>(outcome);
        Assert.Contains("mcp.tool.ask", seenNames);
        Assert.Contains("ask", seenNames);
        Assert.Contains("ask.guard", seenNames);
        Assert.Contains("ask.retrieval", seenNames);
        Assert.Contains("ask.provider", seenNames);
        Assert.Contains("ask.faithfulness", seenNames);
        Assert.DoesNotContain(seenTags, tag => tag.Value?.Contains(Question, StringComparison.Ordinal) == true);
        var root = seenTags.Where(tag => tag.Name == "ask").ToList();
        Assert.Contains(root, tag => tag.Key == "ask.question.length" && tag.Value == AskSteps.Tidy(Question).Length.ToString());
        Assert.Contains(root, tag => tag.Key == "ask.question.sha256" && tag.Value == AskSteps.Sha256(AskSteps.Tidy(Question)));
        Assert.Contains(root, tag => tag.Key == "ask.cost_label" && tag.Value == "MOCK");
        Assert.Contains(root, tag => tag.Key == "ask.cost_note" && tag.Value == "not-a-bill");
        Assert.Contains(root, tag => tag.Key == "prompt.version" && tag.Value == "ask.v1");
        Assert.Contains(root, tag => tag.Key == "model.id" && tag.Value == "deterministic-template");
        Assert.DoesNotContain(seenTags, tag => tag.Value?.Contains(TextSafety.Canary, StringComparison.Ordinal) == true);
        Assert.DoesNotContain(AskSteps.MetricTags("answered", "").Select(tag => tag.Key), key => key.Contains("sha256", StringComparison.Ordinal));
    }

    [Fact]
    public void Export_stays_off_until_a_local_collector_is_named()
    {
        var previous = Environment.GetEnvironmentVariable("OTEL_EXPORTER_OTLP_ENDPOINT");
        var disabled = Environment.GetEnvironmentVariable("OTEL_SDK_DISABLED");
        var botp = Environment.GetEnvironmentVariable("BOTP_OTEL");
        try
        {
            Environment.SetEnvironmentVariable("OTEL_SDK_DISABLED", null);
            Environment.SetEnvironmentVariable("BOTP_OTEL", null);
            Environment.SetEnvironmentVariable("OTEL_EXPORTER_OTLP_ENDPOINT", null);
            Assert.False(OtlpGate.ExportEnabled());
            Environment.SetEnvironmentVariable("OTEL_EXPORTER_OTLP_ENDPOINT", "http://127.0.0.1:18890");
            Assert.True(OtlpGate.ExportEnabled());
            Environment.SetEnvironmentVariable("OTEL_EXPORTER_OTLP_ENDPOINT", "https://eastus.applicationinsights.azure.com/v1/traces");
            Assert.False(OtlpGate.ExportEnabled());
            Environment.SetEnvironmentVariable("OTEL_EXPORTER_OTLP_ENDPOINT", "http://user:secret@127.0.0.1:18890");
            Assert.False(OtlpGate.ExportEnabled());
            Environment.SetEnvironmentVariable("OTEL_EXPORTER_OTLP_ENDPOINT", "http://collector:18890");
            Assert.False(OtlpGate.ExportEnabled());
            Assert.False(OtlpGate.IsLocalHost("collector"));
            Assert.False(OtlpGate.IsLocalHost("10.1.2.3"));
            Assert.False(OtlpGate.IsLocalHost("192.168.1.1"));
            Assert.False(OtlpGate.IsLocalHost("172.16.0.1"));
            Assert.True(OtlpGate.IsLocalHost("127.0.0.1"));
            var unsalted = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(AskSteps.Tidy(Question)))).ToLowerInvariant();
            Assert.NotEqual(unsalted, AskSteps.Sha256(AskSteps.Tidy(Question)));
            Environment.SetEnvironmentVariable("OTEL_EXPORTER_OTLP_ENDPOINT", "http://127.0.0.1:18890");
            Environment.SetEnvironmentVariable("OTEL_SDK_DISABLED", "true");
            Assert.False(OtlpGate.ExportEnabled());
            Assert.Null(OtlpGate.AzureMonitorConnectionString());
        }
        finally
        {
            Environment.SetEnvironmentVariable("OTEL_EXPORTER_OTLP_ENDPOINT", previous);
            Environment.SetEnvironmentVariable("OTEL_SDK_DISABLED", disabled);
            Environment.SetEnvironmentVariable("BOTP_OTEL", botp);
        }
    }

    [Fact]
    public void Trace_parent_is_the_w3c_header_and_not_the_question()
    {
        using var listener = Listen(_ => { }, _ => { });
        using var activity = AskSteps.Tool("ask");
        var request = new HttpRequestMessage(HttpMethod.Get, "http://127.0.0.1:5080/forecasts/upcoming");
        OtlpGate.ApplyTraceParent(request);
        var header = request.Headers.GetValues("traceparent").Single();
        Assert.Equal(activity!.Id, header);
        Assert.StartsWith("00-", header);
        Assert.DoesNotContain(Question, header, StringComparison.Ordinal);
    }

    static ActivityListener Listen(Action<Activity> onStart, Action<Activity> onStop)
    {
        var listener = new ActivityListener
        {
            ShouldListenTo = source => source.Name == AskSteps.SourceName,
            Sample = (ref ActivityCreationOptions<ActivityContext> _) => ActivitySamplingResult.AllDataAndRecorded,
            ActivityStarted = onStart,
            ActivityStopped = onStop,
        };
        ActivitySource.AddActivityListener(listener);
        return listener;
    }
}
