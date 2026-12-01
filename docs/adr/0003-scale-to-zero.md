# Scale to zero, and a £10 monthly budget

Status: Plan only. Not deployed.

Pull request #33, merged on 29 Nov 2026, added `infra/azure` as Terraform for a later demonstration. It has not been applied. There is no Azure subscription wired up from this repository, and CI does not run `terraform apply`.

The plan is a resource group `rg-bestontheplanet-uk-south` in `uksouth`, a Log Analytics workspace with a daily cap and 30-day retention, and two Container Apps (the forecast API and the MCP server). Each app is drawn at 0 to 1 replica so an idle demo does not keep a machine warm. They join the existing environment `cae-golf-assist` in `rg-ukgolfmap-uk-south`. A new environment is not created. Postgres and Service Bus are not in that module. Custom domains `api.` and `mcp.bestontheplanet.org` default off. The click-steps are in `docs/azure-deploy.md`.

A budget alert of 10 a month, at 80% and at 100%, is in the plan so a forgotten replica is noticed before it costs more than a meal. Terraform stores that 10 in the subscription's billing currency. This note calls it £10 on the assumption that the subscription bills in pounds (GBP). The alert has no email until someone enters one at plan time. The cost notes in that pull request are estimates, not a quote. No Azure resource was created.
