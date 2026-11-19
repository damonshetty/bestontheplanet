namespace BestOnThePlanet.Mcp.Core;

public sealed class RagOptions
{
    public string Provider { get; init; } = "mock";

    public bool AzureOpenAiEnabled { get; init; }

    public bool RequestsAzure =>
        Provider.Equals("azure-openai", StringComparison.OrdinalIgnoreCase) && AzureOpenAiEnabled;

    public static RagOptions Resolve(Func<string, string?>? read = null)
    {
        read ??= static _ => null;
        var provider = First(
            Environment.GetEnvironmentVariable("RAG_PROVIDER"),
            read("Mcp:Rag:Provider"),
            "mock");
        var enabled = First(
            Environment.GetEnvironmentVariable("AZURE_OPENAI_ENABLED"),
            read("Mcp:Rag:AzureOpenAiEnabled"),
            "false");
        return new RagOptions
        {
            Provider = string.IsNullOrWhiteSpace(provider) ? "mock" : provider.Trim(),
            AzureOpenAiEnabled = enabled.Equals("true", StringComparison.OrdinalIgnoreCase),
        };
    }

    private static string First(params string?[] values)
    {
        foreach (var value in values)
        {
            if (!string.IsNullOrWhiteSpace(value)) return value.Trim();
        }

        return "";
    }
}
