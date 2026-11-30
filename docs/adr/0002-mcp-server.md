# A .NET MCP server for the rankings and forecasts

Status: Merged to main in pull request #33 on 29 Nov 2026. Not deployed.

The rankings and the forecast demo are easier to show in an interview if a client can call them as tools: search, get an entry, compare, ask, get a forecast, and read the track record. MCP is that tool surface. Claude Desktop and VS Code can point at it later. The planned public URL is `https://mcp.bestontheplanet.org/mcp`. That host is not live.

The server keeps the mock reader on and Azure OpenAI off. It does not call a hosted model. `MCP_REQUIRE_TOKEN` stays false because the read tools are meant to be public, and every response, including health, sends `X-Robots-Tag: noindex, nofollow`.

The code is on `main` and CI builds its container image on every push, but the image is not pushed to a registry and the server is not hosted anywhere. The page you are reading describes it; it does not run it.
