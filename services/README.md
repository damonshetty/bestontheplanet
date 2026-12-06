# Services

| Path | What it is |
| --- | --- |
| `services/forecast` | Lock, score and backtest chess and cricket forecasts. Public mode reads `snapshot/public.json` and does not need Postgres. |
| `services/mcp` | Read-only rankings MCP server, plus `get_forecast` and `track_record`. The mock reader stays on. Prompt versions and the eval scorecard are in `prompts/` and `eval/reports/`. |
| `infra/azure` | Plan-only Container Apps layout. Do not apply it from CI. |
| `docs/ai-showcase.md` | What is public, how to run the containers, and the Azure commands for later. |

```bash
docker compose -f docker-compose.public.yml up --build
```

That binds the forecast API to `127.0.0.1:5080` and the MCP server to `127.0.0.1:5090`.
