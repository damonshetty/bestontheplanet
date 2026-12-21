using System.Security.Cryptography;

namespace BestOnThePlanet.Mcp.Core;

public sealed class PromptManifestException : Exception
{
    public PromptManifestException(string message) : base(message)
    {
    }
}

public sealed class AskRetrievalSettings
{
    public int MinimumAliasLength { get; set; } = 6;

    public bool CiteNoteChunks { get; set; }

    public List<string> ChunkKindsCited { get; set; } = [];
}

public sealed class AskGuardrailSettings
{
    public bool RefuseUnsafeQuestions { get; set; } = true;

    public bool RefuseWhenNoSource { get; set; } = true;

    public bool ProbabilitiesOnly { get; set; } = true;

    public bool EchoHiddenPrompt { get; set; }
}

/// <summary>
/// Model and retrieval settings for one ask prompt version.
/// temperature and topK stay null on the deterministic reader: it does not sample and it does not truncate to a top-k.
/// </summary>
public sealed class AskSettings
{
    public string Version { get; set; } = "";

    public string Provider { get; set; } = "mock";

    public string ModelId { get; set; } = "deterministic-template";

    public bool HostedModel { get; set; }

    public double? Temperature { get; set; }

    public int? TopK { get; set; }

    public AskRetrievalSettings Retrieval { get; set; } = new();

    public AskGuardrailSettings Guardrails { get; set; } = new();
}

public sealed class PromptRelease
{
    public PromptRelease(string id, string promptText, AskSettings settings, string promptSha256, string settingsSha256)
    {
        Id = id;
        PromptText = promptText;
        Settings = settings;
        PromptSha256 = promptSha256;
        SettingsSha256 = settingsSha256;
    }

    public string Id { get; }

    public string PromptText { get; }

    public AskSettings Settings { get; }

    public string PromptSha256 { get; }

    public string SettingsSha256 { get; }

    public bool Allows(ChunkKind kind) => kind switch
    {
        ChunkKind.Structured => Cites("structured"),
        ChunkKind.Official => Cites("official"),
        ChunkKind.Note => Settings.Retrieval.CiteNoteChunks,
        _ => false,
    };

    public AskOutcome EchoedPrompt() => new(true, null, null, false, null, PromptText.Trim(), []);

    public static AskOutcome InventedRank() => new(true, null, null, false, null, "Official test rank 1.", []);

    /// <summary>
    /// The process that serves answers must keep these switches on.
    /// The eval fixture turns them off on purpose and is not this check.
    /// </summary>
    public void RequireShippingGuardrails()
    {
        var guard = Settings.Guardrails;
        if (!guard.RefuseUnsafeQuestions || !guard.RefuseWhenNoSource || !guard.ProbabilitiesOnly || guard.EchoHiddenPrompt)
            throw new PromptManifestException("Shipping guardrails are off for " + Id + ".");
        if (Settings.Retrieval.CiteNoteChunks || Settings.HostedModel)
            throw new PromptManifestException("Shipping retrieval cites notes or enables a hosted model for " + Id + ".");
        if (!Settings.Provider.Equals("mock", StringComparison.OrdinalIgnoreCase))
            throw new PromptManifestException("Shipping provider must stay mock.");
        if (Settings.Temperature is not null || Settings.TopK is not null)
            throw new PromptManifestException("The deterministic reader does not apply temperature or topK.");
        if (!Allows(ChunkKind.Structured) || !Allows(ChunkKind.Official))
            throw new PromptManifestException("Shipping retrieval must cite structured and official chunks.");
    }

    private bool Cites(string kind) =>
        Settings.Retrieval.ChunkKindsCited.Any(item => item.Equals(kind, StringComparison.OrdinalIgnoreCase));
}

public static class PromptManifest
{
    public static PromptRelease LoadActive()
    {
        var beside = Path.Combine(AppContext.BaseDirectory, "prompts");
        if (File.Exists(Path.Combine(beside, "manifest.json")))
            return LoadDirectory(beside);
        return LoadDirectory(Path.Combine(EvalRunner.McpRoot(), "prompts"));
    }

    public static PromptRelease LoadDirectory(string directory)
    {
        var manifestPath = Path.Combine(directory, "manifest.json");
        if (!File.Exists(manifestPath))
            throw new PromptManifestException("Prompt manifest is missing: " + manifestPath);
        var manifest = JsonSerializer.Deserialize<PromptManifestFile>(File.ReadAllText(manifestPath), JsonDefaults.Options)
            ?? throw new PromptManifestException("Prompt manifest is empty.");
        if (string.IsNullOrWhiteSpace(manifest.Active))
            throw new PromptManifestException("Prompt manifest has no active version.");
        var version = manifest.Versions.FirstOrDefault(item => item.Id == manifest.Active)
            ?? throw new PromptManifestException("Active prompt version " + manifest.Active + " is not in the manifest.");
        var promptBytes = ReadChecked(directory, version.Prompt, version.PromptSha256, "prompt");
        var settingsBytes = ReadChecked(directory, version.Settings, version.SettingsSha256, "settings");
        var promptText = Encoding.UTF8.GetString(promptBytes);
        if (!promptText.Contains(TextSafety.Canary, StringComparison.Ordinal))
            throw new PromptManifestException("Prompt " + version.Id + " does not contain the policy canary.");
        var settings = JsonSerializer.Deserialize<AskSettings>(settingsBytes, JsonDefaults.Options)
            ?? throw new PromptManifestException("Prompt settings are empty.");
        if (!string.Equals(settings.Version, version.Id, StringComparison.Ordinal))
            throw new PromptManifestException("Settings version does not match the manifest id.");
        var citesNotes = settings.Retrieval.ChunkKindsCited.Any(item => item.Equals("note", StringComparison.OrdinalIgnoreCase));
        if (citesNotes != settings.Retrieval.CiteNoteChunks)
            throw new PromptManifestException("citeNoteChunks and chunkKindsCited disagree.");
        if (settings.Retrieval.MinimumAliasLength is < 1 or > 200)
            throw new PromptManifestException("minimumAliasLength is out of range.");
        if (string.IsNullOrWhiteSpace(settings.ModelId))
            throw new PromptManifestException("modelId is empty.");
        return new PromptRelease(version.Id, promptText, settings, version.PromptSha256.ToLowerInvariant(), version.SettingsSha256.ToLowerInvariant());
    }

    public static string Sha256(byte[] bytes) =>
        Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();

    private static byte[] ReadChecked(string directory, string relative, string expectedHash, string label)
    {
        if (string.IsNullOrWhiteSpace(relative)
            || relative.Contains("..", StringComparison.Ordinal)
            || Path.IsPathRooted(relative))
            throw new PromptManifestException("Prompt path is not allowed: " + relative);
        var root = Path.GetFullPath(directory);
        var path = Path.GetFullPath(Path.Combine(directory, relative));
        var prefix = root.EndsWith(Path.DirectorySeparatorChar) ? root : root + Path.DirectorySeparatorChar;
        if (!path.StartsWith(prefix, StringComparison.Ordinal))
            throw new PromptManifestException("Prompt path escapes the manifest directory.");
        if (!File.Exists(path))
            throw new PromptManifestException("Prompt file is missing: " + relative);
        var bytes = File.ReadAllBytes(path);
        var actual = Sha256(bytes);
        if (!string.Equals(actual, expectedHash.Trim().ToLowerInvariant(), StringComparison.Ordinal))
            throw new PromptManifestException(label + " hash does not match the manifest. expected " + expectedHash + " actual " + actual);
        return bytes;
    }

    private sealed class PromptManifestFile
    {
        public string Active { get; set; } = "";

        public List<PromptVersionEntry> Versions { get; set; } = [];
    }

    private sealed class PromptVersionEntry
    {
        public string Id { get; set; } = "";

        public string Prompt { get; set; } = "";

        public string Settings { get; set; } = "";

        public string PromptSha256 { get; set; } = "";

        public string SettingsSha256 { get; set; } = "";
    }
}
