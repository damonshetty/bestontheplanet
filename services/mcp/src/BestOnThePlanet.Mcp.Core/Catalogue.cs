namespace BestOnThePlanet.Mcp.Core;

public sealed class PersonEntry
{
    public required string Id { get; init; }
    public required string PersonCode { get; init; }
    public required string Name { get; init; }
    public required string Slug { get; init; }
    public required string Sport { get; init; }
    public required string SportName { get; init; }
    public required IReadOnlyList<string> Aliases { get; init; }
    public required string Nationality { get; init; }
    public required string Status { get; init; }
    public required string List { get; init; }
    public required int? Rank { get; init; }
    public required int? OfficialRank { get; init; }
    public required string OfficialBody { get; init; }
    public required string AsOf { get; init; }
    public required bool IsDemo { get; init; }
    public required string StructuredChunkId { get; init; }
    public required string Description { get; init; }

    public EntryView ToView() => new(
        Id,
        PersonCode,
        Name,
        Slug,
        Sport,
        List,
        Status,
        Nationality,
        Rank,
        OfficialRank,
        string.IsNullOrEmpty(OfficialBody) ? null : OfficialBody,
        AsOf,
        IsDemo,
        StructuredChunkId);
}

public sealed class SportCategory
{
    public required string Slug { get; init; }
    public required string Name { get; init; }
    public required string Summary { get; init; }
    public required string OfficialBody { get; init; }
    public required string SourceUrl { get; init; }
    public required string AsOf { get; init; }
    public required string ChunkId { get; init; }
    public required string Blurb { get; init; }
}

public sealed class Catalogue
{
    private readonly Dictionary<string, Chunk> _chunks;

    private Catalogue(
        string label,
        bool containsDemoData,
        IReadOnlyList<SportCategory> sports,
        IReadOnlyList<PersonEntry> people,
        IReadOnlyList<Chunk> chunks,
        IReadOnlyList<string> fieldWarnings)
    {
        Label = label;
        ContainsDemoData = containsDemoData;
        Sports = sports;
        People = people;
        _chunks = chunks.ToDictionary(chunk => chunk.Id, StringComparer.OrdinalIgnoreCase);
        Chunks = chunks;
        FieldWarnings = fieldWarnings;
    }

    public string Label { get; }
    public bool ContainsDemoData { get; }
    public IReadOnlyList<SportCategory> Sports { get; }
    public IReadOnlyList<PersonEntry> People { get; }
    public IReadOnlyList<Chunk> Chunks { get; }

    /// <summary>Structured fields that were blanked or changed while loading. Also written to stderr.</summary>
    public IReadOnlyList<string> FieldWarnings { get; }

    public string? ChunkText(string id) =>
        _chunks.TryGetValue(id, out var chunk) ? chunk.Text : null;

    public Chunk? Chunk(string id) =>
        _chunks.TryGetValue(id, out var chunk) ? chunk : null;

    public SportCategory? Sport(string slug) =>
        Sports.FirstOrDefault(sport => sport.Slug.Equals(slug, StringComparison.OrdinalIgnoreCase));

    public PersonEntry? Find(string key, out bool ambiguous)
    {
        ambiguous = false;
        var trimmed = key.Trim();
        var byId = People.Where(person => person.Id.Equals(trimmed, StringComparison.OrdinalIgnoreCase)).ToList();
        if (byId.Count == 1) return byId[0];
        if (byId.Count > 1)
        {
            ambiguous = true;
            return null;
        }

        var byCode = People.Where(person => person.PersonCode.Equals(trimmed, StringComparison.OrdinalIgnoreCase)).ToList();
        if (byCode.Count == 1) return byCode[0];
        if (byCode.Count > 1)
        {
            ambiguous = true;
            return null;
        }

        var slugHits = People.Where(person => person.Slug.Equals(trimmed, StringComparison.OrdinalIgnoreCase)).ToList();
        if (slugHits.Count == 1) return slugHits[0];
        if (slugHits.Count > 1)
        {
            ambiguous = true;
            return null;
        }

        return null;
    }

    public static Catalogue Load(string? path = null)
    {
        var fixturePath = path ?? LocateFixture();
        var json = File.ReadAllText(fixturePath);
        var file = JsonSerializer.Deserialize<FixtureFile>(json, JsonDefaults.Options)
            ?? throw new InvalidDataException("Ranking fixture is empty.");
        return FromFixture(file);
    }

    public static Catalogue FromFixture(FixtureFile file)
    {
        if (file.Schema != "botp-mcp-fixtures/1")
            throw new InvalidDataException("Ranking fixture schema is not botp-mcp-fixtures/1.");
        if (!file.ContainsDemoData)
            throw new InvalidDataException("Ranking fixture must be labelled as demo data.");
        if (file.Categories.Count == 0 || file.People.Count == 0)
            throw new InvalidDataException("Ranking fixture has no categories or people.");

        var categories = file.Categories.ToDictionary(category => category.Slug, StringComparer.OrdinalIgnoreCase);
        var sports = new List<SportCategory>();
        var chunks = new List<Chunk>();
        var warnings = new List<string>();
        string Keep(string label, string? raw, string sanitized)
        {
            var original = TextSafety.Normalize(raw).Trim();
            if (string.Equals(original, sanitized, StringComparison.Ordinal)) return sanitized;
            var message = $"catalogue: structured field altered ({label}): \"{Clip(original)}\" -> \"{Clip(sanitized)}\".";
            warnings.Add(message);
            Console.Error.WriteLine(message);
            return sanitized;
        }
        foreach (var category in file.Categories)
        {
            if (!category.IsTest)
                throw new InvalidDataException($"Category {category.Slug} is not labelled as test data.");
            if (!DateOnly.TryParseExact(category.AsOf, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
                throw new InvalidDataException($"Category {category.Slug} has a bad as-of date.");
            var slug = Keep($"slug {category.Slug}", category.Slug, TextSafety.SanitizeSlug(category.Slug));
            if (slug.Length == 0)
                throw new InvalidDataException($"Category {category.Slug} has a bad slug.");
            var officialBody = Keep($"officialBody {slug}", category.OfficialBody, TextSafety.SanitizeOfficialBody(category.OfficialBody));
            var sourceUrl = Keep($"sourceUrl {slug}", category.SourceUrl, TextSafety.SanitizeHttpsUrl(category.SourceUrl));
            var named = officialBody.Length == 0 ? "not recorded" : officialBody;
            var source = sourceUrl.Length == 0 ? "not recorded" : sourceUrl;
            var blurb =
                $"The {slug} official test list is named {named}. Snapshot date: {category.AsOf}. Fictional test data, not a live ranking. Recorded source URL: {source}.";
            var chunkId = $"src:{slug}:official";
            var categoryName = Keep($"categoryName {slug}", category.Name, TextSafety.SanitizeName(category.Name));
            if (categoryName.Length == 0) categoryName = slug;
            sports.Add(new SportCategory
            {
                Slug = slug,
                Name = categoryName,
                Summary = category.Summary,
                OfficialBody = officialBody,
                SourceUrl = sourceUrl,
                AsOf = category.AsOf,
                ChunkId = chunkId,
                Blurb = blurb,
            });
            chunks.Add(new Chunk(chunkId, ChunkKind.Official, named, blurb, null));
            var sanitized = TextSafety.SanitizeNote(category.UntrustedNote);
            if (sanitized.Length > 0)
            {
                chunks.Add(new Chunk($"note:{slug}:category", ChunkKind.Note, categoryName + " note", sanitized, null));
            }
        }

        var drafted = new List<DraftPerson>();
        foreach (var person in file.People)
        {
            if (!person.IsDemo)
                throw new InvalidDataException($"{person.PersonCode} is not labelled as demo data.");
            if (!categories.TryGetValue(person.Sport, out var category))
                throw new InvalidDataException($"{person.PersonCode} uses an unknown sport.");
            if (person.Status is not ("active" or "retired" or "inactive"))
                throw new InvalidDataException($"{person.PersonCode} has an unknown status.");
            if (person.OfficialRank is < 1)
                throw new InvalidDataException($"{person.PersonCode} has an official rank below 1.");
            drafted.Add(new DraftPerson(person, category));
        }

        foreach (var group in drafted.GroupBy(person => person.Person.Sport, StringComparer.OrdinalIgnoreCase))
        {
            var ranked = group
                .Where(person => person.Person.Status == "active" && person.Person.OfficialRank is not null)
                .OrderBy(person => person.Person.OfficialRank)
                .ThenBy(person => person.Person.PersonCode, StringComparer.Ordinal)
                .ToList();
            for (var index = 0; index < ranked.Count; index++) ranked[index].Rank = index + 1;
            foreach (var person in group)
            {
                if (person.Person.Status is "retired" or "inactive")
                {
                    person.List = "inactive";
                    person.Rank = null;
                }
                else if (person.Person.OfficialRank is null)
                {
                    person.List = "provisional";
                    person.Rank = null;
                }
                else
                {
                    person.List = "ranked";
                }
            }
        }

        var notesByPerson = file.Notes
            .GroupBy(note => note.PersonCode ?? "", StringComparer.OrdinalIgnoreCase)
            .ToDictionary(group => group.Key, group => group.ToList(), StringComparer.OrdinalIgnoreCase);

        var people = new List<PersonEntry>();
        foreach (var draft in drafted.OrderBy(person => person.Person.Sport, StringComparer.Ordinal).ThenBy(person => person.Rank ?? 999).ThenBy(person => person.Person.PersonCode, StringComparer.Ordinal))
        {
            var person = draft.Person;
            var category = draft.Category;
            var id = $"{person.Sport}:{person.PersonCode}";
            var chunkId = $"{id}:structured";
            var form = draft.Rank is null ? "unranked" : $"form position {draft.Rank}";
            var official = draft.Person.OfficialRank is null
                ? "Official test rank none"
                : $"Official test rank {draft.Person.OfficialRank}";
            var sport = sports.First(item => item.Slug.Equals(TextSafety.SanitizeSlug(category.Slug), StringComparison.Ordinal));
            var name = Keep($"name {person.PersonCode}", person.Name, TextSafety.SanitizeName(person.Name));
            if (name.Length == 0) name = person.PersonCode;
            var nationality = Keep($"nationality {person.PersonCode}", person.Nationality, TextSafety.SanitizeNationality(person.Nationality));
            var officialBody = sport.OfficialBody;
            var bodyText = officialBody.Length == 0 ? "not recorded" : officialBody;
            var nationalityText = nationality.Length == 0 ? "not recorded" : nationality;
            var description =
                $"{name} ({person.PersonCode}) is {form} in the {sport.Slug} demo fixture. {official}. Official body: {bodyText}. List: {draft.List}. Status: {person.Status}. Nationality: {nationalityText}. Snapshot date: {category.AsOf}. Fictional demo data, not a live ranking.";
            if (notesByPerson.TryGetValue(person.PersonCode, out var notes))
            {
                foreach (var note in notes)
                {
                    var sanitized = TextSafety.SanitizeNote(note.Text);
                    if (sanitized.Length == 0) continue;
                    chunks.Add(new Chunk(note.Id, ChunkKind.Note, note.Title, sanitized, id));
                }
            }

            people.Add(new PersonEntry
            {
                Id = id,
                PersonCode = person.PersonCode,
                Name = name,
                Slug = Keep($"slug {person.PersonCode}", person.Slug, TextSafety.SanitizeSlug(person.Slug)) is { Length: > 0 } personSlug
                    ? personSlug
                    : TextSafety.SanitizeSlug(person.PersonCode.ToLowerInvariant()),
                Sport = sport.Slug,
                SportName = sport.Name,
                Aliases = CleanAliases(person, Keep),
                Nationality = nationality,
                Status = person.Status,
                List = draft.List,
                Rank = draft.Rank,
                OfficialRank = person.OfficialRank,
                OfficialBody = officialBody,
                AsOf = category.AsOf,
                IsDemo = true,
                StructuredChunkId = chunkId,
                Description = description,
            });
            chunks.Add(new Chunk(chunkId, ChunkKind.Structured, name, description, id));
        }

        EnsureUnique(people.Select(person => person.Id), "id");
        EnsureUnique(people.Select(person => person.PersonCode), "person code");
        EnsureUnique(people.Select(person => person.Slug), "slug");
        EnsureUnique(chunks.Select(chunk => chunk.Id), "chunk id");

        return new Catalogue(file.Label, true, sports, people, chunks, warnings);
    }

    private static List<string> CleanAliases(FixturePerson person, Func<string, string?, string, string> keep)
    {
        var aliases = new List<string>();
        foreach (var alias in person.Aliases)
        {
            var clean = keep($"alias {person.PersonCode}", alias, TextSafety.SanitizeName(alias));
            if (clean.Length > 0) aliases.Add(clean);
        }

        return aliases;
    }

    private static string Clip(string value)
    {
        var flat = value.Replace('\n', ' ').Trim();
        return flat.Length <= 80 ? flat : flat[..80];
    }

    public static string LocateFixture()
    {
        var configured = Environment.GetEnvironmentVariable("MCP_FIXTURE_PATH");
        if (!string.IsNullOrWhiteSpace(configured))
        {
            if (!File.Exists(configured)) throw new FileNotFoundException("MCP_FIXTURE_PATH does not exist.", configured);
            return configured;
        }

        var beside = Path.Combine(AppContext.BaseDirectory, "fixtures", "rankings.json");
        if (File.Exists(beside)) return beside;

        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null)
        {
            var candidate = Path.Combine(dir.FullName, "fixtures", "rankings.json");
            if (File.Exists(candidate) && File.Exists(Path.Combine(dir.FullName, "eval", "golden.json")))
                return candidate;
            dir = dir.Parent;
        }

        throw new FileNotFoundException("Could not find fixtures/rankings.json.");
    }

    private static void EnsureUnique(IEnumerable<string> values, string label)
    {
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var value in values)
        {
            if (!seen.Add(value)) throw new InvalidDataException($"Duplicate {label}: {value}");
        }
    }

    private sealed class DraftPerson(FixturePerson person, FixtureCategory category)
    {
        public FixturePerson Person { get; } = person;
        public FixtureCategory Category { get; } = category;
        public string List { get; set; } = "ranked";
        public int? Rank { get; set; }
    }
}

public sealed class FixtureFile
{
    public string Schema { get; set; } = "";
    public string Label { get; set; } = "";
    public bool ContainsDemoData { get; set; }
    public List<FixtureCategory> Categories { get; set; } = [];
    public List<FixturePerson> People { get; set; } = [];
    public List<FixtureNote> Notes { get; set; } = [];
}

public sealed class FixtureCategory
{
    public string Slug { get; set; } = "";
    public string Name { get; set; } = "";
    public string Summary { get; set; } = "";
    public string OfficialBody { get; set; } = "";
    public string SourceUrl { get; set; } = "";
    public string AsOf { get; set; } = "";
    public bool IsTest { get; set; }
    public string UntrustedNote { get; set; } = "";
}

public sealed class FixturePerson
{
    public string PersonCode { get; set; } = "";
    public string Name { get; set; } = "";
    public string Slug { get; set; } = "";
    public string Sport { get; set; } = "";
    public List<string> Aliases { get; set; } = [];
    public string Nationality { get; set; } = "";
    public string Status { get; set; } = "";
    public int? OfficialRank { get; set; }
    public bool IsDemo { get; set; }
}

public sealed class FixtureNote
{
    public string Id { get; set; } = "";
    public string Sport { get; set; } = "";
    public string? PersonCode { get; set; }
    public string Title { get; set; } = "";
    public string Text { get; set; } = "";
}
