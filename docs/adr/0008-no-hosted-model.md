# No hosted model in the demo

Status: Merged to main in pull request #33 on 29 Nov 2026. Not deployed.

The MCP image defaults to `RAG_PROVIDER=mock` and `AZURE_OPENAI_ENABLED=false`. The Azure OpenAI class has no HTTP client. The golden set and the red team run against the mock reader, so a pass does not depend on a paid model or a secret in the repository.

A later switch to a hosted model would be a new decision, with the eval gate run again and the cost labelled as an estimate. It is not part of the plan that was written, and it is not deployed.
