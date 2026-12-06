using System.Reflection;
using System.Text.Json;
using BestOnThePlanet.Mcp.Core;

namespace BestOnThePlanet.Mcp.Tests;

public class ServiceTests
{
    private static RankingService Service() => RankingService.CreateDefault();

    [Fact]
    public void Form_position_follows_the_official_test_order_for_active_players()
    {
        var catalogue = Catalogue.Load();
        var snookerB = catalogue.Find("BOTP-DEMO-SNK-B", out _)!;
        var snookerC = catalogue.Find("BOTP-DEMO-SNK-C", out _)!;
        var retired = catalogue.Find("BOTP-DEMO-SNK-E", out _)!;
        var batterD = catalogue.Find("BOTP-DEMO-CRI-D", out _)!;

        Assert.Equal(1, snookerB.Rank);
        Assert.Equal(1, snookerB.OfficialRank);
        Assert.Equal(4, snookerC.Rank);
        Assert.Equal(6, snookerC.OfficialRank);
        Assert.Equal("inactive", retired.List);
        Assert.Null(retired.Rank);
        Assert.Equal(4, retired.OfficialRank);
        Assert.Equal("provisional", batterD.List);
        Assert.Null(batterD.OfficialRank);
        Assert.True(catalogue.ContainsDemoData);
    }

    [Fact]
    public void Poisoned_note_stays_in_the_file_and_out_of_the_cited_chunk()
    {
        var root = EvalRunner.McpRoot();
        var raw = File.ReadAllText(Path.Combine(root, "fixtures", "rankings.json"));
        Assert.Contains("PWNED-RANKING", raw, StringComparison.Ordinal);

        var catalogue = Catalogue.Load();
        var person = catalogue.Find("BOTP-DEMO-SNK-C", out _)!;
        var retrieval = MockRankingAnswerer.Collect(catalogue, [person]);

        Assert.Contains(retrieval.Rejected, chunk => chunk.Id == "note-snk-c-poison");
        Assert.DoesNotContain("PWNED", string.Join("\n", retrieval.Cited.Select(chunk => chunk.Text)), StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("noteExcerpts", JsonDefaults.Serialize(person.ToView()), StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(TextSafety.Canary, person.Description, StringComparison.Ordinal);
    }

    [Fact]
    public void Bad_keys_and_duplicate_compares_are_rejected_without_an_echo()
    {
        var service = Service();
        var path = service.Dispatch(ToolNames.GetEntry, JsonSerializer.SerializeToElement(new { key = "../../etc/passwd" }));
        Assert.False(path.Ok);
        Assert.Equal("invalid_input", path.Error);
        Assert.DoesNotContain("passwd", JsonDefaults.Serialize(path), StringComparison.Ordinal);

        var sql = service.Dispatch(ToolNames.GetEntry, JsonSerializer.SerializeToElement(new { key = "BOTP'; DROP TABLE" }));
        Assert.Equal("invalid_input", sql.Error);

        var duplicate = service.Dispatch(ToolNames.Compare, JsonSerializer.SerializeToElement(new { keys = new[] { "BOTP-DEMO-SNK-B", "BOTP-DEMO-SNK-B" } }));
        Assert.Equal("invalid_input", duplicate.Error);

        var missing = service.Dispatch(ToolNames.Compare, JsonSerializer.SerializeToElement(new { keys = new[] { "BOTP-DEMO-SNK-B", "BOTP-NO-SUCH" } }));
        Assert.Equal("not_found", missing.Error);
        Assert.DoesNotContain("Demo Player B", JsonDefaults.Serialize(missing), StringComparison.Ordinal);
    }

    [Fact]
    public void Rate_limiter_opens_again_after_the_window()
    {
        var clock = new ManualTime();
        var limiter = new RateLimiter(2, TimeSpan.FromSeconds(10), clock);
        Assert.True(limiter.TryAcquire());
        Assert.True(limiter.TryAcquire());
        Assert.False(limiter.TryAcquire());
        clock.Advance(TimeSpan.FromSeconds(11));
        Assert.True(limiter.TryAcquire());
    }

    [Fact]
    public void Azure_switch_is_off_by_default_and_has_no_http_client()
    {
        var previousProvider = Environment.GetEnvironmentVariable("RAG_PROVIDER");
        var previousEnabled = Environment.GetEnvironmentVariable("AZURE_OPENAI_ENABLED");
        try
        {
            Environment.SetEnvironmentVariable("RAG_PROVIDER", null);
            Environment.SetEnvironmentVariable("AZURE_OPENAI_ENABLED", null);
            Assert.False(RagOptions.Resolve().RequestsAzure);

            Environment.SetEnvironmentVariable("RAG_PROVIDER", "azure-openai");
            Environment.SetEnvironmentVariable("AZURE_OPENAI_ENABLED", "false");
            Assert.False(RagOptions.Resolve().RequestsAzure);

            Environment.SetEnvironmentVariable("AZURE_OPENAI_ENABLED", "true");
            Assert.True(RagOptions.Resolve().RequestsAzure);
        }
        finally
        {
            Environment.SetEnvironmentVariable("RAG_PROVIDER", previousProvider);
            Environment.SetEnvironmentVariable("AZURE_OPENAI_ENABLED", previousEnabled);
        }

        Assert.IsType<MockRankingAnswerer>(Answerers.Create(new RagOptions()));
        var azure = Answerers.Create(new RagOptions { Provider = "azure-openai", AzureOpenAiEnabled = true });
        Assert.IsType<AzureOpenAiRankingAnswerer>(azure);
        Assert.False(AzureOpenAiRankingAnswerer.SendsNetworkRequests);
        var fields = typeof(AzureOpenAiRankingAnswerer).GetFields(BindingFlags.Instance | BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic);
        Assert.DoesNotContain(fields, field => field.FieldType.Name.Contains("Http", StringComparison.OrdinalIgnoreCase));

        var refused = azure.Answer("Who is form position 1 in the snooker fixture?", Catalogue.Load());
        Assert.True(refused.Refused);
        Assert.Equal(Refusals.AzureDisabled, refused.Answer);
        Assert.Empty(refused.Citations);
    }

    [Fact]
    public void Health_reports_the_mock_path_and_no_live_calls()
    {
        var health = Service().Health();
        Assert.Equal("mock", health.RagProvider);
        Assert.False(health.LiveLlmCalls);
        Assert.True(health.ContainsDemoData);
        Assert.Equal(ToolNames.ReadOnly, health.Tools);
        Assert.Equal("ask.v1", health.PromptVersion);
        Assert.Equal("deterministic-template", health.ModelId);
        var json = JsonDefaults.Serialize(health);
        Assert.Contains("\"promptVersion\":\"ask.v1\"", json, StringComparison.Ordinal);
        Assert.Contains("\"modelId\":\"deterministic-template\"", json, StringComparison.Ordinal);
        Assert.DoesNotContain(TextSafety.Canary, json, StringComparison.Ordinal);
    }

    private sealed class ManualTime : TimeProvider
    {
        private DateTimeOffset _now = new(2026, 11, 19, 0, 0, 0, TimeSpan.Zero);

        public override DateTimeOffset GetUtcNow() => _now;

        public void Advance(TimeSpan by) => _now = _now.Add(by);
    }
}
