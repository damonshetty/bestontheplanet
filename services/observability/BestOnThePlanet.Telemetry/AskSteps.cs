using System.Diagnostics;
using System.Diagnostics.Metrics;
using System.Security.Cryptography;
using System.Text;

namespace BestOnThePlanet.Telemetry;

/// <summary>
/// One ask timeline. Span tags hold a length and a SHA-256 of the tidied question.
/// They do not hold the question. The hash is not a metric label.
/// Cost is MOCK on this path: no model was called, and the amount is zero. That is not a bill.
/// </summary>
public static class AskSteps
{
    public const string SourceName = "BestOnThePlanet.Mcp";
    public const string MeterName = "BestOnThePlanet.Mcp";
    public static readonly ActivitySource Source = new(SourceName);
    public static readonly Meter Meter = new(MeterName, "1.0.0");

    static readonly Histogram<double> Latency = Meter.CreateHistogram<double>(
        "ask.latency",
        unit: "ms",
        description: "How long one ask took, in milliseconds.");

    static readonly Counter<long> Requests = Meter.CreateCounter<long>(
        "ask.requests",
        unit: "{request}",
        description: "Ask requests. Refusal rate is ask.refusals divided by ask.requests.");

    static readonly Counter<long> Refusals = Meter.CreateCounter<long>(
        "ask.refusals",
        unit: "{refusal}",
        description: "Refused ask requests. A refusal is a finished check, not a crash.");

    static readonly Counter<long> Tokens = Meter.CreateCounter<long>(
        "ask.tokens",
        unit: "{token}",
        description: "Estimated tokens, about four characters to a token. cost.label MOCK is the offline path. ESTIMATE is a rough count, not a bill.");

    static readonly Histogram<double> Cost = Meter.CreateHistogram<double>(
        "ask.estimated_cost_usd",
        unit: "usd",
        description: "NOT A BILL. cost.label MOCK is the offline path and is zero. cost.label ESTIMATE is a rough figure, not an invoice.");

    public static Activity? Tool(string name) =>
        Source.StartActivity("mcp.tool." + name, ActivityKind.Server);

    public static Activity? Begin(string? question)
    {
        var tidy = Tidy(question);
        var activity = Source.StartActivity("ask", ActivityKind.Internal);
        activity?.SetTag("ask.question.length", tidy.Length);
        activity?.SetTag("ask.question.sha256", Sha256(tidy));
        activity?.SetTag("ask.surface", "mcp");
        activity?.SetTag("ask.cost_label", "MOCK");
        activity?.SetTag("ask.cost_note", "not-a-bill");
        activity?.SetTag("model.kind", "mock");
        return activity;
    }

    public static Activity? Step(string name) => Source.StartActivity(name, ActivityKind.Internal);

    public static string Tidy(string? question)
    {
        if (string.IsNullOrWhiteSpace(question)) return "";
        var parts = question.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        return string.Join(' ', parts).Trim();
    }

    static readonly string QuestionSalt = Guid.NewGuid().ToString("n");

    /// <summary>
    /// Salted with a random value for this process. The salt is not written on the span.
    /// </summary>
    public static string Sha256(string tidy) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(QuestionSalt + "\n" + tidy))).ToLowerInvariant();

    public static int EstimateTokens(string? text)
    {
        var chars = text?.Length ?? 0;
        return chars == 0 ? 0 : (int)Math.Ceiling(chars / 4d);
    }

    public static TagList MetricTags(string outcome, string refusal)
    {
        return new TagList
        {
            { "ask.outcome", outcome },
            { "ask.provider", "mock" },
            { "ask.surface", "mcp" },
            { "cost.label", "MOCK" },
            { "ask.refusal", string.IsNullOrEmpty(refusal) ? "none" : refusal },
        };
    }

    public static void Finish(Activity? ask, string? question, string outcome, string? refusal, int citations, string? answer, long elapsedMs)
    {
        var inputTokens = EstimateTokens(Tidy(question));
        var outputTokens = EstimateTokens(answer);
        ask?.SetTag("ask.outcome", outcome);
        ask?.SetTag("ask.refusal_code", refusal ?? "");
        ask?.SetTag("ask.citation_count", citations);
        ask?.SetTag("ask.estimated_input_tokens", inputTokens);
        ask?.SetTag("ask.estimated_output_tokens", outputTokens);
        ask?.SetTag("ask.estimated_cost_usd", 0);
        ask?.SetTag("ask.cost_label", "MOCK");
        ask?.SetTag("ask.cost_note", "not-a-bill");
        if (!OtlpGate.ExportEnabled()) return;
        var tags = MetricTags(outcome, refusal ?? "");
        Latency.Record(elapsedMs, tags);
        Requests.Add(1, tags);
        if (outcome == "refused") Refusals.Add(1, tags);
        Tokens.Add(inputTokens + outputTokens, new TagList
        {
            { "ask.outcome", outcome },
            { "ask.provider", "mock" },
            { "ask.surface", "mcp" },
            { "cost.label", "MOCK" },
        });
        Cost.Record(0, new TagList
        {
            { "ask.provider", "mock" },
            { "cost.label", "MOCK" },
        });
    }
}
