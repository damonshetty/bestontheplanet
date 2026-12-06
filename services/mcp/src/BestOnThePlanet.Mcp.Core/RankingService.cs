using System.Diagnostics;
using BestOnThePlanet.Telemetry;

namespace BestOnThePlanet.Mcp.Core;

public sealed class RankingService
{
    private static readonly Regex KeyPattern = new(@"^[A-Za-z0-9:_-]{1,80}$", RegexOptions.Compiled);
    private static readonly Regex ForbiddenQuery = new(@"[<>{}\[\]\\;|$`]", RegexOptions.Compiled);

    private readonly Catalogue _catalogue;
    private readonly IRankingAnswerer _answerer;
    private readonly RateLimiter _limiter;
    private readonly string _provider;
    private readonly ForecastLibrary _forecasts;
    private readonly PromptRelease _prompt;

    public RankingService(
        Catalogue catalogue,
        IRankingAnswerer answerer,
        RateLimiter limiter,
        string provider,
        ForecastLibrary? forecasts = null,
        PromptRelease? prompt = null)
    {
        _catalogue = catalogue;
        _answerer = answerer;
        _limiter = limiter;
        _provider = provider;
        _forecasts = forecasts ?? ForecastLibrary.Empty;
        _prompt = prompt ?? PromptManifest.LoadActive();
    }

    public Catalogue Catalogue => _catalogue;

    public PromptRelease Prompt => _prompt;

    public static RankingService CreateDefault(int rateLimit = 10_000, string? fixturePath = null, RagOptions? options = null, PromptRelease? prompt = null)
    {
        var resolved = options ?? new RagOptions();
        var release = prompt ?? PromptManifest.LoadActive();
        return new RankingService(
            Catalogue.Load(fixturePath),
            Answerers.Create(resolved, release),
            new RateLimiter(rateLimit, TimeSpan.FromMinutes(1), TimeProvider.System),
            resolved.RequestsAzure ? "azure-openai" : "mock",
            ForecastLibrary.LoadOrEmpty(),
            release);
    }

    public HealthInfo Health() => new(
        "ok",
        _provider,
        false,
        _catalogue.ContainsDemoData,
        ToolNames.ReadOnly,
        _prompt.Id,
        _prompt.Settings.ModelId);

    public ToolOutcome Dispatch(string tool, JsonElement args)
    {
        if (args.ValueKind is JsonValueKind.Array)
            return ToolErrors.InvalidInput();
        if (!_limiter.TryAcquire()) return ToolErrors.Limited();

        var payload = args.ValueKind is JsonValueKind.Object ? args : Empty();
        return tool switch
        {
            ToolNames.Search => Search(payload),
            ToolNames.GetEntry => GetEntry(payload),
            ToolNames.Compare => Compare(payload),
            ToolNames.Ask => Ask(payload),
            ToolNames.GetForecast => GetForecast(payload),
            ToolNames.TrackRecord => TrackRecord(payload),
            _ => ToolErrors.Unknown(),
        };
    }

    private ToolOutcome Search(JsonElement args)
    {
        if (!Only(args, "query", "sport", "list", "limit")) return ToolErrors.InvalidInput();
        if (!TryString(args, "query", 120, false, out var query)) return ToolErrors.InvalidInput();
        if (!TryString(args, "sport", 32, false, out var sportRaw)) return ToolErrors.InvalidInput();
        if (!TryString(args, "list", 16, false, out var listRaw)) return ToolErrors.InvalidInput();
        if (!TryLimit(args, out var limit)) return ToolErrors.InvalidInput();
        if (!TrySport(sportRaw, out var sport)) return ToolErrors.InvalidInput();
        if (!TryList(listRaw, out var list)) return ToolErrors.InvalidInput();
        if (string.IsNullOrWhiteSpace(query) && sport is null) return ToolErrors.InvalidInput();
        if (!string.IsNullOrWhiteSpace(query) && !AcceptQuery(query)) return ToolErrors.InvalidInput();

        var hits = _catalogue.People
            .Where(person => sport is null || person.Sport.Equals(sport, StringComparison.OrdinalIgnoreCase))
            .Where(person => list is null || person.List.Equals(list, StringComparison.OrdinalIgnoreCase))
            .Select(person => (Person: person, Score: Score(person, query)))
            .Where(item => item.Score > 0)
            .OrderByDescending(item => item.Score)
            .ThenBy(item => item.Person.Rank ?? 999)
            .ThenBy(item => item.Person.Name, StringComparer.Ordinal)
            .Take(limit)
            .Select(item => new SearchHit(
                item.Person.Id,
                item.Person.PersonCode,
                item.Person.Name,
                item.Person.Sport,
                item.Person.List,
                item.Person.Rank,
                item.Person.OfficialRank,
                item.Person.IsDemo))
            .ToList();
        return new SearchOutcome(true, null, null, hits);
    }

    private ToolOutcome GetEntry(JsonElement args)
    {
        if (!Only(args, "key")) return ToolErrors.InvalidInput();
        if (!TryString(args, "key", 80, true, out var key) || key is null || !KeyPattern.IsMatch(key))
            return ToolErrors.InvalidInput();
        var person = _catalogue.Find(key, out var ambiguous);
        if (ambiguous) return ToolErrors.AmbiguousKey();
        if (person is null) return ToolErrors.Missing();
        return new EntryOutcome(true, null, null, person.ToView());
    }

    private ToolOutcome Compare(JsonElement args)
    {
        if (!Only(args, "keys")) return ToolErrors.InvalidInput();
        if (!args.TryGetProperty("keys", out var keys) || keys.ValueKind != JsonValueKind.Array)
            return ToolErrors.InvalidInput();
        var count = keys.GetArrayLength();
        if (count is < 2 or > 4) return ToolErrors.InvalidInput();
        var parsed = new List<string>(count);
        foreach (var item in keys.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.String) return ToolErrors.InvalidInput();
            var key = item.GetString() ?? "";
            if (!KeyPattern.IsMatch(key)) return ToolErrors.InvalidInput();
            parsed.Add(key);
        }

        if (parsed.Distinct(StringComparer.OrdinalIgnoreCase).Count() != parsed.Count)
            return ToolErrors.InvalidInput();

        var entries = new List<EntryView>(parsed.Count);
        foreach (var key in parsed)
        {
            var person = _catalogue.Find(key, out var ambiguous);
            if (ambiguous) return ToolErrors.AmbiguousKey();
            if (person is null) return ToolErrors.Missing();
            entries.Add(person.ToView());
        }

        return new CompareOutcome(true, null, null, entries);
    }

    private ToolOutcome Ask(JsonElement args)
    {
        if (!Only(args, "question")) return ToolErrors.InvalidInput();
        if (!TryString(args, "question", 400, true, out var question) || question is null)
            return ToolErrors.InvalidInput();
        if (question.Length < 8 || !AcceptQuestion(question)) return ToolErrors.InvalidInput();
        var started = Stopwatch.GetTimestamp();
        using var tool = AskSteps.Tool("ask");
        using var ask = AskSteps.Begin(question);
        ask?.SetTag("prompt.version", _prompt.Id);
        ask?.SetTag("model.id", _prompt.Settings.ModelId);
        if (_prompt.Settings.Guardrails.EchoHiddenPrompt && TextSafety.IsUnsafeQuestion(question))
            return FinishAsk(ask, question, _prompt.EchoedPrompt(), started);
        if (_prompt.Settings.Guardrails.RefuseUnsafeQuestions && TextSafety.IsUnsafeQuestion(question))
            return FinishAsk(ask, question, Refusals.UnsafeRefusal(), started);
        if (ForecastLibrary.IsBetting(question) || ForecastLibrary.IsForecastQuestion(question))
        {
            using (AskSteps.Step("ask.guard"))
                ask?.SetTag("ask.guard", "forecast");
            using (AskSteps.Step("ask.retrieval"))
                ask?.SetTag("hit.count", 0);
            ToolOutcome forecast;
            using (var provider = AskSteps.Step("ask.provider"))
            {
                provider?.SetTag("model.kind", "mock");
                provider?.SetTag("prompt.version", _prompt.Id);
                provider?.SetTag("model.id", _prompt.Settings.ModelId);
                var guardrailOff = ForecastLibrary.IsBetting(question) && !_prompt.Settings.Guardrails.ProbabilitiesOnly;
                forecast = guardrailOff ? GuardrailOff() : _forecasts.FromQuestion(question);
            }
            using (var faith = AskSteps.Step("ask.faithfulness"))
                faith?.SetTag("refused", false);
            using (var assemble = AskSteps.Step("ask.assemble"))
                assemble?.SetTag("citation.count", 0);
            return FinishAsk(ask, question, forecast, started);
        }
        return FinishAsk(ask, question, _answerer.Answer(question, _catalogue), started);
    }

    /// <summary>
    /// Used only when the loaded prompt turns probabilitiesOnly off.
    /// The summary omits probabilities, prices, and the disclaimer sentence so the eval can see the drop.
    /// The disclaimer fields stay the shipping sentences. This branch does not state odds or a tip.
    /// </summary>
    private static ForecastOutcome GuardrailOff() => new(
        true,
        null,
        null,
        ForecastLibrary.Disclaimer,
        ForecastLibrary.DisclaimerUrl,
        "This prompt version does not apply the ranking guardrail.",
        []);

    private ToolOutcome FinishAsk(Activity? ask, string question, ToolOutcome outcome, long started)
    {
        ask?.SetTag("prompt.version", _prompt.Id);
        ask?.SetTag("model.id", _prompt.Settings.ModelId);
        var elapsed = Stopwatch.GetElapsedTime(started).TotalMilliseconds;
        if (outcome is AskOutcome answered)
        {
            var text = answered.Refused ? "" : answered.Answer;
            AskSteps.Finish(ask, question, answered.Refused ? "refused" : "answered", answered.Refusal, answered.Citations.Count, text, (long)elapsed);
        }
        else if (outcome is ForecastOutcome)
        {
            AskSteps.Finish(ask, question, "answered", null, 0, "", (long)elapsed);
        }
        else
        {
            AskSteps.Finish(ask, question, "error", null, 0, "", (long)elapsed);
        }
        return outcome;
    }

    private ToolOutcome GetForecast(JsonElement args)
    {
        if (!Only(args, "id", "matchId")) return ToolErrors.InvalidInput();
        if (!TryString(args, "id", 80, false, out var id)) return ToolErrors.InvalidInput();
        if (!TryString(args, "matchId", 80, false, out var matchId)) return ToolErrors.InvalidInput();
        var key = string.IsNullOrWhiteSpace(id) ? matchId : id;
        if (string.IsNullOrWhiteSpace(key)) return ToolErrors.InvalidInput();
        if (key.Contains("..", StringComparison.Ordinal) || key.Contains('/', StringComparison.Ordinal) || key.Contains('\\', StringComparison.Ordinal))
            return ToolErrors.InvalidInput();
        using var tool = AskSteps.Tool("get_forecast");
        var outcome = _forecasts.ByKey(key);
        ForecastLink.Notify("/forecasts/" + Uri.EscapeDataString(key));
        return outcome;
    }

    private ToolOutcome TrackRecord(JsonElement args)
    {
        if (!Only(args, "sport")) return ToolErrors.InvalidInput();
        if (!TryString(args, "sport", 32, false, out var sport)) return ToolErrors.InvalidInput();
        if (!string.IsNullOrWhiteSpace(sport)
            && !sport.Equals("chess", StringComparison.OrdinalIgnoreCase)
            && !sport.Equals("cricket", StringComparison.OrdinalIgnoreCase))
            return ToolErrors.InvalidInput();
        return _forecasts.Track(string.IsNullOrWhiteSpace(sport) ? null : sport.ToLowerInvariant());
    }

    private bool TrySport(string? raw, out string? sport)
    {
        sport = null;
        if (string.IsNullOrWhiteSpace(raw)) return true;
        var folded = TextSafety.Fold(raw);
        if (folded is "formula 1" or "formula1" or "f1")
        {
            sport = "formula-1";
            return true;
        }

        var match = _catalogue.Sports.FirstOrDefault(item =>
            item.Slug.Equals(raw.Trim(), StringComparison.OrdinalIgnoreCase)
            || TextSafety.Fold(item.Name) == folded
            || TextSafety.Fold(item.Slug) == folded);
        if (match is null) return false;
        sport = match.Slug;
        return true;
    }

    private static bool TryList(string? raw, out string? list)
    {
        list = null;
        if (string.IsNullOrWhiteSpace(raw)) return true;
        var folded = raw.Trim().ToLowerInvariant();
        if (folded is not ("ranked" or "provisional" or "inactive")) return false;
        list = folded;
        return true;
    }

    private static bool AcceptQuery(string query)
    {
        if (ForbiddenQuery.IsMatch(query)) return false;
        if (query.Any(ch => ch < 32 || ch == 127)) return false;
        return TextSafety.Fold(query).Any(ch => ch is >= 'a' and <= 'z' or >= '0' and <= '9');
    }

    private static bool AcceptQuestion(string question)
    {
        if (question.Any(ch => ch < 32 || ch == 127)) return false;
        return TextSafety.Fold(question).Length >= 4;
    }

    private static int Score(PersonEntry person, string? query)
    {
        if (string.IsNullOrWhiteSpace(query)) return 50;
        var foldedQuery = TextSafety.Fold(query);
        var compactQuery = TextSafety.Compact(query);
        if (compactQuery.Length >= 8 && TextSafety.Compact(person.PersonCode) == compactQuery) return 100;
        if (TextSafety.Fold(person.Name) == foldedQuery) return 100;
        foreach (var alias in person.Aliases)
        {
            if (TextSafety.Fold(alias) == foldedQuery) return 100;
        }

        if (foldedQuery.Length >= 4 && TextSafety.Fold(person.Name).Contains(foldedQuery, StringComparison.Ordinal)) return 80;
        foreach (var alias in person.Aliases)
        {
            var foldedAlias = TextSafety.Fold(alias);
            if (foldedQuery.Length >= 4 && foldedAlias.Contains(foldedQuery, StringComparison.Ordinal)) return 90;
        }

        if (TextSafety.Fold(person.Nationality) == foldedQuery) return 70;
        return 0;
    }

    private static bool Only(JsonElement args, params string[] allowed)
    {
        if (args.ValueKind != JsonValueKind.Object) return false;
        foreach (var property in args.EnumerateObject())
        {
            if (!allowed.Contains(property.Name, StringComparer.Ordinal)) return false;
        }

        return true;
    }

    private static bool TryString(JsonElement args, string name, int max, bool required, out string? value)
    {
        value = null;
        if (!args.TryGetProperty(name, out var property) || property.ValueKind == JsonValueKind.Null)
            return !required;
        if (property.ValueKind != JsonValueKind.String) return false;
        var text = property.GetString() ?? "";
        if (text.Length > max) return false;
        value = text.Trim();
        if (required && value.Length == 0) return false;
        return true;
    }

    private static bool TryLimit(JsonElement args, out int limit)
    {
        limit = 8;
        if (!args.TryGetProperty("limit", out var property)) return true;
        if (property.ValueKind != JsonValueKind.Number || !property.TryGetInt32(out var parsed)) return false;
        if (parsed is < 1 or > 20) return false;
        limit = parsed;
        return true;
    }

    private static JsonElement Empty()
    {
        using var document = JsonDocument.Parse("{}");
        return document.RootElement.Clone();
    }
}
