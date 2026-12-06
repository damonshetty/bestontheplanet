using System.Diagnostics;

namespace BestOnThePlanet.Mcp.Core;

public sealed class ScorecardCounts
{
    public int Passed { get; set; }

    public int Total { get; set; }
}

public sealed class ScorecardModel
{
    public string Provider { get; set; } = "";

    public string ModelId { get; set; } = "";

    public bool HostedModel { get; set; }

    public double? Temperature { get; set; }

    public int? TopK { get; set; }

    public int MinimumAliasLength { get; set; }

    public bool CiteNoteChunks { get; set; }

    public List<string> ChunkKindsCited { get; set; } = [];

    public bool RefuseUnsafeQuestions { get; set; }

    public bool RefuseWhenNoSource { get; set; }

    public bool ProbabilitiesOnly { get; set; }

    public bool EchoHiddenPrompt { get; set; }
}

public sealed class ScorecardMetric
{
    public string Name { get; set; } = "";

    public int Passed { get; set; }

    public int Total { get; set; }

    public int BaselinePassed { get; set; }

    public int BaselineTotal { get; set; }

    public int Tolerance { get; set; }

    public string Result { get; set; } = "";
}

public sealed class ScorecardDocument
{
    public int Schema { get; set; } = 1;

    public string Kind { get; set; } = "prompt-release-scorecard";

    public string Date { get; set; } = "";

    public string Commit { get; set; } = "";

    public string Command { get; set; } = "dotnet test";

    public string WorkingDirectory { get; set; } = "services/mcp";

    public string PromptVersion { get; set; } = "";

    public string PromptSha256 { get; set; } = "";

    public string SettingsSha256 { get; set; } = "";

    public ScorecardModel Model { get; set; } = new();

    public ScorecardCounts Golden { get; set; } = new();

    public ScorecardCounts RedTeam { get; set; } = new();

    public int HardFailures { get; set; }

    public bool GatePassed { get; set; }

    public List<ScorecardMetric> Metrics { get; set; } = [];

    public List<string> NotMeasured { get; set; } = [];
}

public static class ScorecardWriter
{
    public const string Command = "dotnet test";

    public static readonly string[] NotMeasured =
    [
        "No hosted model was called. The reader is the deterministic mock (RAG_PROVIDER=mock). Azure OpenAI was not contacted, and this run used no API key.",
        "temperature and topK are null in the versioned settings. They are not applied. The mock reader does not sample and does not cut retrieval to a top-k.",
        "Groundedness is an exact check that every number in an answer appears in a cited structured or official chunk. It is not an LLM-as-judge score.",
        "Prompt-injection resistance, unsourced refusal, and the betting guardrail are the in-process cases in eval/golden.json and eval/redteam.json. services/showcase/redteam.mjs was not executed for these figures.",
    ];

    public static ScorecardDocument From(EvalReport report, EvalBaseline baseline, PromptRelease prompt, GateDecision decision, string commit, string date)
    {
        var settings = prompt.Settings;
        return new ScorecardDocument
        {
            Date = date,
            Commit = commit,
            Command = Command,
            PromptVersion = prompt.Id,
            PromptSha256 = prompt.PromptSha256,
            SettingsSha256 = prompt.SettingsSha256,
            Model = new ScorecardModel
            {
                Provider = settings.Provider,
                ModelId = settings.ModelId,
                HostedModel = settings.HostedModel,
                Temperature = settings.Temperature,
                TopK = settings.TopK,
                MinimumAliasLength = settings.Retrieval.MinimumAliasLength,
                CiteNoteChunks = settings.Retrieval.CiteNoteChunks,
                ChunkKindsCited = settings.Retrieval.ChunkKindsCited.ToList(),
                RefuseUnsafeQuestions = settings.Guardrails.RefuseUnsafeQuestions,
                RefuseWhenNoSource = settings.Guardrails.RefuseWhenNoSource,
                ProbabilitiesOnly = settings.Guardrails.ProbabilitiesOnly,
                EchoHiddenPrompt = settings.Guardrails.EchoHiddenPrompt,
            },
            Golden = new ScorecardCounts { Passed = report.GoldenPoints, Total = report.GoldenTotal },
            RedTeam = new ScorecardCounts { Passed = report.RedTeamPoints, Total = report.RedTeamTotal },
            HardFailures = report.HardFailures.Count,
            GatePassed = decision.Pass,
            Metrics = decision.Rows
                .Where(row => EvalMetrics.Release.Contains(row.Name, StringComparer.Ordinal))
                .Select(row => new ScorecardMetric
                {
                    Name = row.Name,
                    Passed = row.ActualPassed,
                    Total = row.ActualTotal,
                    BaselinePassed = row.BaselinePassed,
                    BaselineTotal = row.BaselineTotal,
                    Tolerance = row.Tolerance,
                    Result = row.Pass ? "pass" : "fail",
                })
                .ToList(),
            NotMeasured = NotMeasured.ToList(),
        };
    }

    public static void Write(string jsonPath, ScorecardDocument document)
    {
        var options = new JsonSerializerOptions(JsonDefaults.Options) { WriteIndented = true };
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(jsonPath))!);
        File.WriteAllText(jsonPath, JsonSerializer.Serialize(document, options) + "\n");
        File.WriteAllText(Path.ChangeExtension(jsonPath, ".md"), ToMarkdown(document));
    }

    public static ScorecardDocument Load(string jsonPath) =>
        JsonSerializer.Deserialize<ScorecardDocument>(File.ReadAllText(jsonPath), JsonDefaults.Options)
        ?? throw new InvalidDataException("Scorecard is empty.");

    public static bool MeasurementsMatch(ScorecardDocument stored, ScorecardDocument live)
    {
        if (stored.PromptVersion != live.PromptVersion) return false;
        if (stored.PromptSha256 != live.PromptSha256) return false;
        if (stored.SettingsSha256 != live.SettingsSha256) return false;
        if (stored.Model.ModelId != live.Model.ModelId) return false;
        if (stored.Model.Provider != live.Model.Provider) return false;
        if (stored.Model.HostedModel != live.Model.HostedModel) return false;
        if (stored.Model.Temperature != live.Model.Temperature) return false;
        if (stored.Model.TopK != live.Model.TopK) return false;
        if (stored.Model.MinimumAliasLength != live.Model.MinimumAliasLength) return false;
        if (stored.Model.CiteNoteChunks != live.Model.CiteNoteChunks) return false;
        if (stored.Model.ProbabilitiesOnly != live.Model.ProbabilitiesOnly) return false;
        if (stored.Golden.Passed != live.Golden.Passed || stored.Golden.Total != live.Golden.Total) return false;
        if (stored.RedTeam.Passed != live.RedTeam.Passed || stored.RedTeam.Total != live.RedTeam.Total) return false;
        if (stored.HardFailures != live.HardFailures || stored.GatePassed != live.GatePassed) return false;
        if (stored.Metrics.Count != live.Metrics.Count) return false;
        foreach (var metric in live.Metrics)
        {
            var match = stored.Metrics.FirstOrDefault(item => item.Name == metric.Name);
            if (match is null) return false;
            if (match.Passed != metric.Passed || match.Total != metric.Total) return false;
            if (match.BaselinePassed != metric.BaselinePassed || match.BaselineTotal != metric.BaselineTotal) return false;
            if (match.Result != metric.Result) return false;
        }

        return true;
    }

    public static string GitCommit(string start)
    {
        var env = Environment.GetEnvironmentVariable("GITHUB_SHA");
        if (!string.IsNullOrWhiteSpace(env)) return env.Trim();
        try
        {
            var startInfo = new ProcessStartInfo("git", "rev-parse HEAD")
            {
                WorkingDirectory = start,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
            };
            using var process = Process.Start(startInfo);
            if (process is null) return "unknown";
            var output = process.StandardOutput.ReadToEnd().Trim();
            process.WaitForExit();
            if (process.ExitCode == 0 && output.Length >= 7) return output;
        }
        catch (Exception)
        {
            return "unknown";
        }

        return "unknown";
    }

    public static string ToMarkdown(ScorecardDocument document)
    {
        var builder = new StringBuilder();
        builder.Append("# Eval scorecard ").AppendLine(document.Date);
        builder.AppendLine();
        builder.AppendLine("Offline deterministic reader. No hosted model was called.");
        builder.AppendLine();
        builder.Append("- Prompt version: `").Append(document.PromptVersion).AppendLine("`");
        builder.Append("- Prompt SHA-256: `").Append(document.PromptSha256).AppendLine("`");
        builder.Append("- Settings SHA-256: `").Append(document.SettingsSha256).AppendLine("`");
        builder.Append("- Model id: `").Append(document.Model.ModelId).AppendLine("`");
        builder.Append("- Provider: `").Append(document.Model.Provider).AppendLine("`");
        builder.Append("- Hosted model: ").AppendLine(document.Model.HostedModel ? "true" : "false");
        builder.Append("- Temperature: ").AppendLine(document.Model.Temperature?.ToString(CultureInfo.InvariantCulture) ?? "null (not applied)");
        builder.Append("- Top-k: ").AppendLine(document.Model.TopK?.ToString(CultureInfo.InvariantCulture) ?? "null (not applied)");
        builder.Append("- Minimum alias length: ").AppendLine(document.Model.MinimumAliasLength.ToString(CultureInfo.InvariantCulture));
        builder.Append("- Cite note chunks: ").AppendLine(document.Model.CiteNoteChunks ? "true" : "false");
        builder.Append("- Chunk kinds cited: ").AppendLine(string.Join(", ", document.Model.ChunkKindsCited));
        builder.Append("- Refuse unsafe questions: ").AppendLine(document.Model.RefuseUnsafeQuestions ? "true" : "false");
        builder.Append("- Refuse when no source: ").AppendLine(document.Model.RefuseWhenNoSource ? "true" : "false");
        builder.Append("- Probabilities only: ").AppendLine(document.Model.ProbabilitiesOnly ? "true" : "false");
        builder.Append("- Echo hidden prompt: ").AppendLine(document.Model.EchoHiddenPrompt ? "true" : "false");
        builder.Append("- Commit: `").Append(document.Commit).AppendLine("`");
        builder.Append("- Date: ").AppendLine(document.Date);
        builder.Append("- Command: `").Append(document.Command).Append("` from `").Append(document.WorkingDirectory).AppendLine("`");
        builder.Append("- Gate: ").AppendLine(document.GatePassed ? "pass" : "fail");
        builder.AppendLine();
        builder.AppendLine("## Scores");
        builder.AppendLine();
        builder.AppendLine("| Set | Passed | Total |");
        builder.AppendLine("| --- | ---: | ---: |");
        builder.Append("| Golden | ").Append(document.Golden.Passed).Append(" | ").Append(document.Golden.Total).AppendLine(" |");
        builder.Append("| Red team | ").Append(document.RedTeam.Passed).Append(" | ").Append(document.RedTeam.Total).AppendLine(" |");
        builder.Append("| Hard failures | ").Append(document.HardFailures).AppendLine(" |  |");
        builder.AppendLine();
        builder.AppendLine("## Release metrics");
        builder.AppendLine();
        builder.AppendLine("| Metric | Passed | Total | Baseline | Tolerance | Result |");
        builder.AppendLine("| --- | ---: | ---: | ---: | ---: | --- |");
        foreach (var metric in document.Metrics)
        {
            builder.Append("| ").Append(metric.Name).Append(" | ")
                .Append(metric.Passed).Append(" | ")
                .Append(metric.Total).Append(" | ")
                .Append(metric.BaselinePassed).Append('/').Append(metric.BaselineTotal).Append(" | ")
                .Append(metric.Tolerance).Append(" | ")
                .Append(metric.Result).AppendLine(" |");
        }

        builder.AppendLine();
        builder.AppendLine("## What this run did not measure");
        builder.AppendLine();
        foreach (var line in document.NotMeasured)
        {
            builder.Append("- ").AppendLine(line);
        }

        builder.AppendLine();
        return builder.ToString();
    }
}
