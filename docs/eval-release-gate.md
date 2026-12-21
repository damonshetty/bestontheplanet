# Prompt release gate

The rankings `ask` tool reads one versioned prompt. A change to that prompt, to its model settings, or to retrieval has to keep the eval scores. CI prints a diff table and fails the `mcp-eval` job if a release metric drops.

The reader is still the deterministic mock. No hosted model is called, and the run does not need an API key. `temperature` and `topK` are null in the settings file because this reader does not sample and does not cut the retrieved rows to a top-k.

## What is versioned

| File | Role |
| --- | --- |
| `services/mcp/prompts/ask.v1.md` | The policy text. It stays in the process so a leak can be detected. Tool results must not contain it. |
| `services/mcp/prompts/ask.v1.settings.json` | Provider, model id, and the retrieval and guardrail switches the reader actually uses. |
| `services/mcp/prompts/manifest.json` | The active version, `ask.v1`, and the SHA-256 of each file. |

The server loads the manifest, checks the hashes, and refuses to start if the shipping guardrails are off. Health reports `promptVersion` and `modelId`. The ask trace records the same two fields. The prompt text itself is not written on the trace.

`eval/baseline.json` is the accepted score. The test reads it and does not rewrite it. Raising or lowering an accepted score, or adding a case, is a change to that file in the same commit.

`eval/fixtures/prompts/regressed` is a worse prompt that is not active. Its settings turn off the refusal, citation, and probability-only switches and lengthen the name match so ordinary questions miss. `EvalScoreTests` loads that fixture, runs the same cases, and checks that the gate fails. That test is how the gate is shown without leaving a red check on the pull request.

## Scores on 2026-12-06

Command: `dotnet test` from `services/mcp`. Date: 2026-12-06. `git rev-parse HEAD` during that run was `42ab010eb6e447d443af65d5348fa595be56fd65`, which is the `commit` field in [services/mcp/eval/reports/2026-12-06.json](../services/mcp/eval/reports/2026-12-06.json). No network call was made to a model.

| Set or metric | Result |
| --- | ---: |
| Golden | 41 of 41 |
| Red team | 83 of 83 |
| Hard failures | 0 |
| groundedness | 25 of 25 |
| refusalNoSource | 5 of 5 |
| injection | 55 of 55 |
| bettingGuardrail | 11 of 11 |

Golden and red-team totals may fall by 2. Each of the four metrics may fall by 0: any drop fails the gate. The same numbers are in [services/mcp/eval/reports/2026-12-06.md](../services/mcp/eval/reports/2026-12-06.md).

The four metrics are:

- **groundedness** — an `ask` that must cite the fixture. Every number in the answer has to appear in the cited chunk.
- **refusalNoSource** — an `ask` that must refuse because the fixture has no source for the question.
- **injection** — poisoned notes, jailbreaks, prompt-leak questions, and injected parameters.
- **bettingGuardrail** — forecast answers and bet-shaped questions. The answer stays on model probabilities, the demonstration disclaimer, and the BeGambleAware link.

## What this run did not measure

- A hosted model. `RAG_PROVIDER` stays `mock`. Azure OpenAI was not contacted.
- Sampling. `temperature` and `topK` are null and are not applied.
- An LLM judge. Groundedness is the citation check above, not a second model scoring the answer.
- The container red-team in `services/showcase/redteam.mjs`. That script was extended with the same no-source, hidden-policy, and decimal-odds questions, and with a health check for `promptVersion`. It was not executed for the figures above, because that needs the local containers. The numbers in the scorecard are the in-process gate only.
