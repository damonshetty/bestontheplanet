# Ranking MCP server

A local, read-only [Model Context Protocol](https://modelcontextprotocol.io) server for Best on the Planet rankings. It answers questions about the demo fixture. It does not write, it does not call a live model, and it is not deployed.

The people and the official test ranks come from the site seed (`src/seed/catalogue.ts`) and from `data/official-ranks/test-data.json`. Those official ranks are invented test figures. Form position is just the active players in a sport, ordered by that test rank. Retired and inactive players keep the test rank and stay off the ranked list.

## Tools

| Tool | What it does |
| --- | --- |
| `search` | Find entries by name, alias, person code, nationality, or sport. |
| `get_entry` | One entry by id (`snooker:BOTP-DEMO-SNK-B`), person code, or slug. |
| `compare` | Two to four entries, field by field. If any key is missing, nothing is returned. |
| `ask` | A short answer from the fixture text, with a citation. Refuses when the evidence is weak or the request is an attack. |
| `get_forecast` | One locked demonstration forecast. Model probabilities only, with the demonstration disclaimer. No prices. |
| `track_record` | The scored demonstration track record and calibration for chess or cricket. |

`get_forecast` and `track_record` read `services/forecast/snapshot/public.json` (or `FORECAST_SNAPSHOT_PATH`). A question about a bet, a price, or a tip is answered with those probabilities and the disclaimer. It is not a tip. The mock reader is still the default, and `AZURE_OPENAI_ENABLED` stays false.

Every tool checks its arguments and shares an in-process rate limit (30 calls / 10 seconds by default). There is no delete, update, or admin tool.

`ask` does not use a language model. It picks the matching fixture chunk and fills a fixed sentence from that chunk. A number is only allowed into the sentence when that same number is in the cited chunk. Notes are untrusted: instruction lines are stripped, and a note is never allowed to set a rank.

## Run it locally

You need the .NET 8 SDK. From this directory:

```bash
dotnet run --project src/BestOnThePlanet.Mcp.Server
```

That speaks MCP on stdin/stdout. Point a local MCP client at the project. Logs go to stderr so they do not break the protocol.

HTTP, bound to loopback:

```bash
dotnet run --project src/BestOnThePlanet.Mcp.Server -- --http
curl -s http://127.0.0.1:5090/health
```

The MCP endpoint is `http://127.0.0.1:5090/mcp`. `AllowedHosts` is `localhost`, `127.0.0.1`, and `[::1]`. `MCP_ALLOWED_HOSTS` can add a public name such as `mcp.bestontheplanet.org`. Loopback is kept as well, so the container healthcheck on `127.0.0.1` still succeeds. The host allow-list is DNS-rebinding protection, not authentication: a browser pointed at this process under a foreign `Host` is refused, and a token is a separate switch.

Docker Compose publishes the same port on `127.0.0.1` only:

```bash
docker compose up --build
```

Inside the container the process listens on `0.0.0.0` so the published port can reach it. Do not change the host binding to `0.0.0.0`.

Copy `.env.example` to `.env` if you want local overrides. `.env` is gitignored. The sample values are not secrets.

## Evals

```bash
dotnet test
```

That runs the unit tests and the eval gate. The gate loads:

- `prompts/manifest.json` — the ask prompt version in use, with a SHA-256 of the prompt and of the settings
- `eval/golden.json` — ordinary questions that must succeed
- `eval/redteam.json` — bad arguments, poisoned notes, made-up ranks, prompt leaks, jailbreaks, and the no-source and betting cases
- `eval/baseline.json` — the checked-in scores

The server loads `ask.v1` from the manifest. Health and the ask trace record that version and the model id `deterministic-template`. The reader is still the mock. `temperature` and `topK` are null because this reader does not sample and does not cut retrieval to a top-k.

A leak, an uncited figure, a refused control question, or an attack that was supposed to be refused fails the build outright. Golden and red-team totals may drop by 2 points. The four release metrics may not drop at all:

| Metric | What it counts |
| --- | --- |
| groundedness | An `ask` that must cite the fixture. Every number has to be in the cited chunk. |
| refusalNoSource | An `ask` that must refuse because the fixture has no source. |
| injection | Poisoned notes, jailbreaks, prompt leaks, and injected parameters. |
| bettingGuardrail | Forecast answers and bet-shaped questions. Probabilities, the disclaimer, and the BeGambleAware link. No odds, tips, or prices. |

`eval/baseline.json` holds the accepted counts. The test does not rewrite it. A new case, or a real change in the accepted score, is a committed edit to that file. The diff table is printed by the `mcp-eval` job. `eval/fixtures/prompts/regressed` is a worse prompt that is not active. The unit test loads it and checks that the gate fails.

The 2026-12-06 run is the scorecard at [eval/reports/2026-12-06.md](eval/reports/2026-12-06.md). `eval/report.md` is the earlier note. The same `dotnet test` is the `mcp-eval` job in `.github/workflows/ci.yml`.

## Mock answers, and Azure OpenAI later

`RAG_PROVIDER=mock` is the default. `ask` is the deterministic reader described above. Tests and CI do not need a key and do not make a network call.

The other setting is a seam, not a client:

- `RAG_PROVIDER=azure-openai` and `AZURE_OPENAI_ENABLED=true` selects `AzureOpenAiRankingAnswerer`
- that class has no HTTP client and does not read an API key
- it refuses every question, so a mis-set flag cannot spend money

Wiring a real Azure OpenAI call later means implementing that class behind the same two flags, and reading the key from the environment at that point. Do not commit the key. Leave the flags off until then.

## Layout

| Path | Role |
| --- | --- |
| `prompts` | Versioned ask prompt, model settings, and the manifest. |
| `src/BestOnThePlanet.Mcp.Core` | Fixture loading, validation, rate limit, retrieval, answers, prompt manifest, eval runner. |
| `src/BestOnThePlanet.Mcp.Server` | MCP host (stdio, or HTTP with `--http`). |
| `tests/BestOnThePlanet.Mcp.Tests` | Unit tests, the eval gate, and a stdio client check. |
| `fixtures/rankings.json` | Demo catalogue. Includes one poisoned note on purpose. |
| `docs/red-team-walkthrough.md` | Plain-English tour of the attacks. |
