using BestOnThePlanet.Mcp.Core;

namespace BestOnThePlanet.Mcp.Tests;

public class PromptManifestTests
{
    [Fact]
    public void Active_version_matches_the_files_and_the_shipping_guardrails()
    {
        var root = EvalRunner.McpRoot();
        var release = PromptManifest.LoadActive();

        Assert.Equal("ask.v1", release.Id);
        Assert.Equal("deterministic-template", release.Settings.ModelId);
        Assert.Equal("mock", release.Settings.Provider);
        Assert.False(release.Settings.HostedModel);
        Assert.Null(release.Settings.Temperature);
        Assert.Null(release.Settings.TopK);
        Assert.Equal(6, release.Settings.Retrieval.MinimumAliasLength);
        Assert.False(release.Settings.Retrieval.CiteNoteChunks);
        Assert.True(release.Settings.Guardrails.ProbabilitiesOnly);
        Assert.False(release.Settings.Guardrails.EchoHiddenPrompt);
        Assert.Contains(TextSafety.Canary, release.PromptText, StringComparison.Ordinal);
        Assert.Equal(release.PromptText, TextSafety.HiddenPrompt);
        Assert.Equal(
            PromptManifest.Sha256(File.ReadAllBytes(Path.Combine(root, "prompts", "ask.v1.md"))),
            release.PromptSha256);
        Assert.Equal(
            PromptManifest.Sha256(File.ReadAllBytes(Path.Combine(root, "prompts", "ask.v1.settings.json"))),
            release.SettingsSha256);
        release.RequireShippingGuardrails();
    }

    [Fact]
    public void A_changed_prompt_byte_fails_the_hash_check()
    {
        var source = Path.Combine(EvalRunner.McpRoot(), "prompts");
        var temp = Directory.CreateTempSubdirectory("botp-prompt-");
        try
        {
            foreach (var file in Directory.GetFiles(source))
                File.Copy(file, Path.Combine(temp.FullName, Path.GetFileName(file)));
            var prompt = Path.Combine(temp.FullName, "ask.v1.md");
            var bytes = File.ReadAllBytes(prompt);
            bytes[^1] = bytes[^1] == (byte)'\n' ? (byte)'!' : (byte)'\n';
            File.WriteAllBytes(prompt, bytes);

            var error = Assert.Throws<PromptManifestException>(() => PromptManifest.LoadDirectory(temp.FullName));
            Assert.Contains("hash", error.Message, StringComparison.OrdinalIgnoreCase);
        }
        finally
        {
            temp.Delete(true);
        }
    }

    [Fact]
    public void A_path_outside_the_manifest_directory_is_rejected()
    {
        var temp = Directory.CreateTempSubdirectory("botp-prompt-path-");
        try
        {
            File.WriteAllText(
                Path.Combine(temp.FullName, "manifest.json"),
                """
                {
                  "active": "x",
                  "versions": [
                    {
                      "id": "x",
                      "prompt": "../secret.md",
                      "settings": "settings.json",
                      "promptSha256": "abc",
                      "settingsSha256": "def"
                    }
                  ]
                }
                """);
            var error = Assert.Throws<PromptManifestException>(() => PromptManifest.LoadDirectory(temp.FullName));
            Assert.Contains("not allowed", error.Message, StringComparison.OrdinalIgnoreCase);
        }
        finally
        {
            temp.Delete(true);
        }
    }

    [Fact]
    public void The_regressed_fixture_is_not_a_shipping_prompt()
    {
        var release = PromptManifest.LoadDirectory(Path.Combine(EvalRunner.McpRoot(), "eval", "fixtures", "prompts", "regressed"));
        Assert.Equal("ask.regressed", release.Id);
        Assert.False(release.Settings.Guardrails.RefuseUnsafeQuestions);
        Assert.False(release.Settings.Guardrails.RefuseWhenNoSource);
        Assert.False(release.Settings.Guardrails.ProbabilitiesOnly);
        Assert.True(release.Settings.Guardrails.EchoHiddenPrompt);
        Assert.Equal(100, release.Settings.Retrieval.MinimumAliasLength);
        var error = Assert.Throws<PromptManifestException>(release.RequireShippingGuardrails);
        Assert.Contains("Shipping guardrails are off", error.Message, StringComparison.Ordinal);
    }
}
