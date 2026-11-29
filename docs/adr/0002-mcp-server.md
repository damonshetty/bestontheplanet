# A .NET MCP server for the rankings and forecasts

Status: Draft pull request #33, not merged. Not part of this branch.

The rankings and the forecast demo are easier to show in an interview if a client can call them as tools: search, get an entry, compare, ask, get a forecast, and read the track record. MCP is that tool surface. Claude Desktop and VS Code can point at it later. The planned public URL is `https://mcp.bestontheplanet.org/mcp`. That host is not live.

The server in draft pull request #33 keeps the mock reader on and Azure OpenAI off. It does not call a hosted model. `MCP_REQUIRE_TOKEN` stays false because the read tools are meant to be public, and every response, including health, sends `X-Robots-Tag: noindex, nofollow`.

Nothing in that pull request is on `main`. The page you are reading is describing it, not shipping it.
