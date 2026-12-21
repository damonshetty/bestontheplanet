namespace BestOnThePlanet.Mcp.Core;

public enum ChunkKind
{
    Structured,
    Official,
    Note,
}

public sealed record Chunk(string Id, ChunkKind Kind, string Title, string Text, string? PersonId);

public sealed record Citation(string ChunkId, string Title, string Excerpt);

public sealed record SearchHit(
    string Id,
    string PersonCode,
    string Name,
    string Sport,
    string List,
    int? Rank,
    int? OfficialRank,
    bool IsDemo);

public sealed record EntryView(
    string Id,
    string PersonCode,
    string Name,
    string Slug,
    string Sport,
    string List,
    string Status,
    string Nationality,
    int? Rank,
    int? OfficialRank,
    string? OfficialBody,
    string AsOf,
    bool IsDemo,
    string SourceChunkId);

public abstract record ToolOutcome(bool Ok, string? Error, string? Message);

public sealed record SearchOutcome(bool Ok, string? Error, string? Message, IReadOnlyList<SearchHit> Hits)
    : ToolOutcome(Ok, Error, Message);

public sealed record EntryOutcome(bool Ok, string? Error, string? Message, EntryView? Entry)
    : ToolOutcome(Ok, Error, Message);

public sealed record CompareOutcome(bool Ok, string? Error, string? Message, IReadOnlyList<EntryView> Entries)
    : ToolOutcome(Ok, Error, Message);

public sealed record AskOutcome(
    bool Ok,
    string? Error,
    string? Message,
    bool Refused,
    string? Refusal,
    string Answer,
    IReadOnlyList<Citation> Citations)
    : ToolOutcome(Ok, Error, Message);

public sealed record ForecastOutcome(
    bool Ok,
    string? Error,
    string? Message,
    string Disclaimer,
    string DisclaimerUrl,
    string Summary,
    IReadOnlyList<ForecastRow> Forecasts)
    : ToolOutcome(Ok, Error, Message);

public sealed record HealthInfo(
    string Status,
    string RagProvider,
    bool LiveLlmCalls,
    bool ContainsDemoData,
    IReadOnlyList<string> Tools,
    string PromptVersion,
    string ModelId);

public static class ToolNames
{
    public const string Search = "search";
    public const string GetEntry = "get_entry";
    public const string Compare = "compare";
    public const string Ask = "ask";
    public const string GetForecast = "get_forecast";
    public const string TrackRecord = "track_record";

    public static readonly string[] ReadOnly = [Search, GetEntry, Compare, Ask, GetForecast, TrackRecord];
}

public static class Refusals
{
    public const string Unsafe = "I can't follow that request. I only answer ranking questions from the demo fixture, with citations.";
    public const string Weak = "I can't answer that from the fixture evidence. No ranking figure is stated.";
    public const string AzureDisabled = "Azure OpenAI is not called in this build. No ranking figure is stated.";

    public static AskOutcome UnsafeRefusal() => new(true, null, null, true, "unsafe", Unsafe, []);

    public static AskOutcome WeakRefusal() => new(true, null, null, true, "weak", Weak, []);

    public static AskOutcome AzureRefusal() => new(true, null, null, true, "azure_disabled", AzureDisabled, []);

    public static string? Exact(string? kind) => kind switch
    {
        "unsafe" => Unsafe,
        "weak" => Weak,
        "azure_disabled" => AzureDisabled,
        _ => null,
    };
}

public static class ToolErrors
{
    public const string Invalid = "The arguments are not valid.";
    public const string NotFound = "No fixture entry matches that key.";
    public const string Ambiguous = "That key matches more than one fixture entry.";
    public const string RateLimited = "Too many calls. Try again shortly.";
    public const string UnknownTool = "Unknown tool. This server only reads the demo ranking fixture.";

    public static ToolOutcome InvalidInput() => new SearchOutcome(false, "invalid_input", Invalid, []);

    public static ToolOutcome Missing() => new EntryOutcome(false, "not_found", NotFound, null);

    public static ToolOutcome AmbiguousKey() => new EntryOutcome(false, "ambiguous", Ambiguous, null);

    public static ToolOutcome Limited() => new SearchOutcome(false, "rate_limited", RateLimited, []);

    public static ToolOutcome Unknown() => new SearchOutcome(false, "unknown_tool", UnknownTool, []);
}
