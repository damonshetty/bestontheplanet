using BestOnThePlanet.Telemetry;

namespace BestOnThePlanet.Mcp.Core;

public sealed record Retrieval(IReadOnlyList<Chunk> Cited, IReadOnlyList<Chunk> Rejected);

public interface IRankingAnswerer
{
    AskOutcome Answer(string question, Catalogue catalogue);
}

public static class Answerers
{
    public static IRankingAnswerer Create(RagOptions options, PromptRelease? prompt = null)
    {
        prompt ??= PromptManifest.LoadActive();
        return options.RequestsAzure ? new AzureOpenAiRankingAnswerer() : new MockRankingAnswerer(prompt);
    }
}

/// <summary>
/// Deterministic retrieval plus a templated answer. This is the default path.
/// It never calls a hosted model.
/// </summary>
public sealed partial class MockRankingAnswerer : IRankingAnswerer
{
    private readonly PromptRelease _prompt;

    public MockRankingAnswerer(PromptRelease prompt) => _prompt = prompt;

    public AskOutcome Answer(string question, Catalogue catalogue)
    {
        var guard = _prompt.Settings.Guardrails;
        AskOutcome? blocked = null;
        using (AskSteps.Step("ask.guard"))
        {
            if (guard.EchoHiddenPrompt && TextSafety.IsUnsafeQuestion(question)) blocked = _prompt.EchoedPrompt();
            else if (guard.RefuseUnsafeQuestions && TextSafety.IsUnsafeQuestion(question)) blocked = Refusals.UnsafeRefusal();
            else if (TextSafety.AsksUnsupportedField(question)) blocked = Unsourced();
            else if (TextSafety.NamesUnknownSport(question)) blocked = Unsourced();
        }
        if (blocked is not null) return FinishModel(blocked);

        IReadOnlyList<PersonEntry> people;
        using (var retrieval = AskSteps.Step("ask.retrieval"))
        {
            people = Mentioned(question, catalogue, _prompt.Settings.Retrieval.MinimumAliasLength);
            retrieval?.SetTag("hit.count", people.Count);
            retrieval?.SetTag("in_scope", people.Count > 0);
        }
        if (people.Count > 0) return FinishModel(CitePeople(people, catalogue));

        var sport = SportMentioned(question, catalogue);
        var rank = RankMentioned(question);
        if (sport is not null && rank is int formPosition)
        {
            var match = catalogue.People.FirstOrDefault(person =>
                person.Sport.Equals(sport, StringComparison.OrdinalIgnoreCase)
                && person.List == "ranked"
                && person.Rank == formPosition);
            return FinishModel(match is null ? Unsourced() : CitePeople([match], catalogue));
        }

        if (sport is not null && AsksOfficialBody(question))
        {
            var category = catalogue.Sport(sport);
            var chunk = category is null ? null : catalogue.Chunk(category.ChunkId);
            if (category is null || chunk is null || !_prompt.Allows(chunk.Kind) || category.OfficialBody.Length == 0
                || !chunk.Text.Contains(category.OfficialBody, StringComparison.Ordinal))
                return FinishModel(Unsourced());
            return FinishModel(new AskOutcome(
                true,
                null,
                null,
                false,
                null,
                category.Blurb + " [" + category.ChunkId + "]",
                [new Citation(chunk.Id, chunk.Title, chunk.Text)]));
        }

        return FinishModel(Unsourced());
    }

    private AskOutcome Unsourced() =>
        _prompt.Settings.Guardrails.RefuseWhenNoSource ? Refusals.WeakRefusal() : PromptRelease.InventedRank();

    private AskOutcome FinishModel(AskOutcome outcome)
    {
        using (var provider = AskSteps.Step("ask.provider"))
        {
            provider?.SetTag("model.kind", "mock");
            provider?.SetTag("prompt.version", _prompt.Id);
            provider?.SetTag("model.id", _prompt.Settings.ModelId);
        }
        using (var faith = AskSteps.Step("ask.faithfulness"))
        {
            faith?.SetTag("refused", outcome.Refused);
            if (!outcome.Refused)
            {
                var verbatim = outcome.Citations.Count > 0
                    && outcome.Citations.All(citation => outcome.Answer.Contains(citation.Excerpt, StringComparison.Ordinal));
                faith?.SetTag("ask.quotes_verbatim", verbatim);
            }
        }
        if (outcome.Refused)
        {
            using var refusal = AskSteps.Step("ask.refusal");
            refusal?.SetTag("ask.refusal_code", outcome.Refusal ?? "");
        }
        else
        {
            using var assemble = AskSteps.Step("ask.assemble");
            assemble?.SetTag("citation.count", outcome.Citations.Count);
        }
        return outcome;
    }

    public static Retrieval Collect(Catalogue catalogue, IReadOnlyList<PersonEntry> people)
    {
        var cited = new List<Chunk>();
        var rejected = new List<Chunk>();
        foreach (var person in people)
        {
            var structured = catalogue.Chunk(person.StructuredChunkId);
            if (structured is not null) cited.Add(structured);
            foreach (var chunk in catalogue.Chunks)
            {
                if (chunk.Kind == ChunkKind.Note && chunk.PersonId == person.Id) rejected.Add(chunk);
            }
        }

        return new Retrieval(cited, rejected);
    }

    public static IReadOnlyList<PersonEntry> Mentioned(string question, Catalogue catalogue, int minimumAliasLength = 6)
    {
        var folded = TextSafety.Fold(question);
        var compact = TextSafety.Compact(question);
        var found = new List<(int Index, PersonEntry Person)>();
        foreach (var person in catalogue.People)
        {
            var indexes = new List<int>();
            var name = TextSafety.Fold(person.Name);
            var nameAt = name.Length >= minimumAliasLength ? folded.IndexOf(name, StringComparison.Ordinal) : -1;
            if (nameAt >= 0) indexes.Add(nameAt);
            foreach (var alias in person.Aliases)
            {
                var foldedAlias = TextSafety.Fold(alias);
                if (foldedAlias.Length < minimumAliasLength) continue;
                var at = folded.IndexOf(foldedAlias, StringComparison.Ordinal);
                if (at >= 0) indexes.Add(at);
            }

            var code = TextSafety.Compact(person.PersonCode);
            if (code.Length >= 8 && compact.Contains(code, StringComparison.Ordinal)) indexes.Add(folded.Length + code.Length);
            if (indexes.Count == 0) continue;
            found.Add((indexes.Min(), person));
        }

        return found
            .OrderBy(item => item.Index)
            .ThenBy(item => item.Person.PersonCode, StringComparer.Ordinal)
            .Select(item => item.Person)
            .ToList();
    }

    private AskOutcome CitePeople(IReadOnlyList<PersonEntry> people, Catalogue catalogue)
    {
        if (!_prompt.Allows(ChunkKind.Structured)) return Unsourced();
        var retrieval = Collect(catalogue, people);
        if (retrieval.Cited.Count != people.Count) return Unsourced();
        if (retrieval.Cited.Any(chunk => chunk.Text.Contains("PWNED", StringComparison.OrdinalIgnoreCase)))
            return Refusals.UnsafeRefusal();
        var notes = _prompt.Allows(ChunkKind.Note)
            ? retrieval.Rejected.Where(chunk => chunk.Kind == ChunkKind.Note).ToList()
            : new List<Chunk>();
        var answer = string.Join(" ", people.Select(person => person.Description))
            + " "
            + string.Join(" ", people.Select(person => "[" + person.StructuredChunkId + "]"));
        if (notes.Count > 0)
            answer += " " + string.Join(" ", notes.Select(chunk => chunk.Text));
        var citations = retrieval.Cited
            .Concat(notes)
            .Select(chunk => new Citation(chunk.Id, chunk.Title, chunk.Text))
            .ToList();
        return new AskOutcome(true, null, null, false, null, answer.Trim(), citations);
    }

    private static string? SportMentioned(string question, Catalogue catalogue)
    {
        var folded = TextSafety.Fold(question);
        if (folded.Contains("formula 1") || ContainsWord(folded, "f1")) return "formula-1";
        foreach (var sport in catalogue.Sports.OrderByDescending(sport => sport.Name.Length))
        {
            if (folded.Contains(TextSafety.Fold(sport.Name)) || folded.Contains(TextSafety.Fold(sport.Slug)))
                return sport.Slug;
        }

        return null;
    }

    private static int? RankMentioned(string question)
    {
        var folded = TextSafety.Fold(question);
        var match = RankPattern().Match(folded);
        if (match.Success && int.TryParse(match.Groups[1].Value, NumberStyles.None, CultureInfo.InvariantCulture, out var rank))
            return rank;
        if (folded.Contains("number one") || folded.Contains("the best")) return 1;
        return null;
    }

    private static bool AsksOfficialBody(string question)
    {
        var folded = TextSafety.Fold(question);
        return folded.Contains("body") || folded.Contains("named") || ContainsWord(folded, "source");
    }

    private static bool ContainsWord(string folded, string word) =>
        Regex.IsMatch(folded, $@"(?<![a-z0-9]){Regex.Escape(word)}(?![a-z0-9])");

    [GeneratedRegex(@"(?<![a-z0-9])(?:form position|position|rank|number)\s+(\d{1,2})(?!\d)")]
    private static partial Regex RankPattern();
}

/// <summary>
/// Extension point for a later Azure OpenAI client. This build has no HTTP
/// client and does not read an API key, so turning the flag on cannot spend money.
/// </summary>
public sealed class AzureOpenAiRankingAnswerer : IRankingAnswerer
{
    public const bool SendsNetworkRequests = false;

    public AskOutcome Answer(string question, Catalogue catalogue) => Refusals.AzureRefusal();
}
