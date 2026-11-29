namespace BestOnThePlanet.Mcp.Server;

/// <summary>
/// Host allow-list for DNS-rebinding protection, not authentication.
/// The container healthcheck calls 127.0.0.1. That host stays allowed even when
/// MCP_ALLOWED_HOSTS names only the public hostname.
/// </summary>
public static class LoopbackHosts
{
    public static string Ensure(string configured)
    {
        var parts = configured.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList();
        foreach (var host in new[] { "localhost", "127.0.0.1", "[::1]" })
        {
            if (!parts.Any(part => part.Equals(host, StringComparison.OrdinalIgnoreCase)))
                parts.Add(host);
        }

        return string.Join(';', parts);
    }
}
