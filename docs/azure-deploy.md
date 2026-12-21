# Putting the forecast API and the MCP server on Azure

This is the list of clicks. Nothing in the pull request creates an Azure resource, pushes an image, or deploys the site. CI checks the Terraform files. It does not log in to Azure and it does not run `terraform apply`.

The two apps join the Container Apps environment that is already there: `cae-golf-assist`, in the resource group `rg-ukgolfmap-uk-south`, in the subscription named **Azure subscription 1**. The free trial allows one Container Apps environment in each region, so this plan does not create another one. It does not create `cae-bestontheplanet-demo`, and it does not turn the existing environment into a dedicated or workload-profile environment.

Azure OpenAI stays off. The MCP server keeps `RAG_PROVIDER=mock`.

## 1. Review the pull request

Open the pull request and read `infra/azure`. You are looking for two new apps, `ca-forecast` and `ca-mcp`, a Key Vault, a Log Analytics workspace, Application Insights, and a budget. You should not see a new Container Apps environment.

Merge it yourself when you are happy. Do not merge it if you do not want the files on `main` yet. Merging does not create anything in Azure.

## 2. Open Azure Cloud Shell

1. Open [https://shell.azure.com](https://shell.azure.com).
2. Choose **Bash**.
3. If it asks which subscription, choose **Azure subscription 1**.
4. Check the name:

```bash
az account show --query name -o tsv
```

That line should print `Azure subscription 1`. If it prints something else, stop. The plan refuses other subscriptions unless you set `allow_other_subscription`, which you should not do on a whim.

## 3. Get the code

After the pull request is on `main`:

```bash
git clone https://github.com/damonshetty/bestontheplanet.git
cd bestontheplanet
git checkout main
cd infra/azure
terraform init
```

`terraform init` downloads the Azure provider. It does not create a resource.

## 4. Do not import the existing environment

Terraform reads `cae-golf-assist`. It does not own it. `terraform import` would put that environment into this state, and a later apply could change or remove the golf map. Do not run import.

You can look at the environment without changing it:

```bash
az containerapp env show \
  --name cae-golf-assist \
  --resource-group rg-ukgolfmap-uk-south \
  --query "{name:name, region:location}" -o table
```

The region should be `uksouth`. If the name is missing, stop. This plan will not create a replacement.

## 5. Make the tokens, then plan

You need three secrets. Type them when Terraform asks. Do not put them on the command line, and do not commit them.

- A GitHub personal access token with **read:packages**, so Azure can pull the images. This is the pull token. It is not the Actions secret in the next section.
- Two long random strings, one for each app. In Cloud Shell:

```bash
openssl rand -base64 32
```

Run that twice. Snapshot mode still refuses locks, results and prices, with or without the forecast token.

If today is no longer 1 December 2026, set the budget start to the first day of the current month. The time must be midnight UTC. Example for January 2027: `2027-01-01T00:00:00Z`. Pass only that date on the command line.

```bash
terraform plan -var="budget_start=2026-12-01T00:00:00Z"
```

Terraform then asks for `ghcr_token`, `forecast_api_token`, `mcp_api_token` and `budget_email`. Type your own email. There is no address in the repository, on purpose.

The next `terraform plan` or `terraform apply` must be given the **working** `ghcr_token`. That is the read:packages token you set with `az containerapp registry set` after the first apply stored a bad one in Key Vault. If you press enter for an old value, or type the earlier token again, apply writes that bad token back and the apps stop being able to pull images. Do not commit the token.

Read the plan before you type `yes`:

- `azurerm_container_app_environment.shared` is a data source. It is not in the "will be created" list, and nothing is destroyed in `rg-ukgolfmap-uk-south`.
- New resources sit in `rg-bestontheplanet-uk-south`: the two apps, one user-assigned managed identity, a Key Vault, a Log Analytics workspace with a 0.1 GB daily cap, workspace-based Application Insights, and a budget of 10.
- Each app is 0.25 vCPU, 0.5 GiB, maximum 1 replica. The minimum is `min_replicas`, which defaults to 0. A `terraform.tfvars` value of 1 keeps one replica of each app warm.
- `caj-cricsheet-refresh` is absent. The nightly job is off. Section 13 is how you turn it on later. Do not turn it on in this first apply.
- `kill_switch` is false, so the public ingress stays open.

## 6. Apply

When the plan matches that list:

```bash
terraform apply -var="budget_start=2026-12-01T00:00:00Z"
```

Use the same budget start you used for the plan. Type `yes`. When it asks for `ghcr_token`, paste the working read:packages token, the one already on the apps from `az containerapp registry set`. An apply that sends the earlier bad token puts that bad token back into Key Vault and the registry settings.

The first revision sometimes fails because Key Vault permissions take a minute to spread. Wait two minutes and run apply again. Do not import the environment to get past that.

The outputs `forecast_fqdn` and `mcp_fqdn` are the public host names. Every response, including health, sends `X-Robots-Tag: noindex, nofollow`. Browsers on `https://bestontheplanet.org` and `https://www.bestontheplanet.org` are allowed. Other origins are refused. Each client address is limited to 60 requests a minute.

## 7. Create the GHCR token secret

This is a second token, for GitHub Actions, with **write:packages**. The pull token from step 5 stays in Key Vault. Do not paste either token into a file in the repository.

1. GitHub → **Settings** (your user) → **Developer settings** → **Personal access tokens**. Create a token that can write packages for this repository.
2. Open the repository → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
3. Name: `GHCR_TOKEN`. Value: that token.
4. Leave the repository variable `BOTP_PUSH_IMAGES` unset. The push workflow then does nothing, even if you press Run.
5. When you actually want the images in GHCR: **Variables** → **New repository variable**. Name `BOTP_PUSH_IMAGES`, value `true`. Then **Actions** → **Push images to GHCR** → **Run workflow**.

That workflow does not run on a git push. CI still builds the images on the runner, including the refresh image, and does not push them. Push the images before you expect the apps to start, or the first revision will fail to pull `ghcr.io/damonshetty/bestontheplanet-forecast:demo` and `ghcr.io/damonshetty/bestontheplanet-mcp:demo`. The nightly job, once you turn it on, also needs `ghcr.io/damonshetty/bestontheplanet-live:demo`. The same workflow pushes that image. Leave it until section 13.

A second apply is not required after the push if the apps are already created. Restart the revision from the portal, or run apply again, so Azure pulls the new image.

## 8. Budget email

You already typed it at the prompt. Alerts fire at 80% and at 100% of `budget_amount` (default 10) for `rg-bestontheplanet-uk-south` only. The golf map group is not in that budget. The number 10 is in the subscription's billing currency. A free trial is often billed in US dollars, so 10 may mean $10 rather than £10. Check **Cost Management** → **Budgets** after the apply and change `budget_amount` if the currency is not what you wanted. Do not raise it above 10 without editing the Terraform check, which refuses a larger number.

To change the address later, run apply again and type the new address. Do not commit it.

## 9. Kill switch

From `infra/azure` in Cloud Shell:

```bash
terraform apply -var="kill_switch=true" -var="budget_start=2026-12-01T00:00:00Z"
```

Terraform asks for the tokens and the email again. If you would rather not retype them, create `infra/azure/terraform.tfvars` in Cloud Shell only. That filename is gitignored. Do not download it, and do not commit it.

`kill_switch=true` does two things on the next apply:

- Both apps set `PUBLIC_KILL_SWITCH`, so forecast data routes and the MCP endpoint return 503. Health checks stay 200, which stops Azure restarting them in a loop.
- The public ingress closes, so the host names stop answering on the internet.

To bring them back:

```bash
terraform apply -var="kill_switch=false" -var="budget_start=2026-12-01T00:00:00Z"
```

The default is minimum 0 and maximum 1, so an idle app scales to zero. The kill switch is how you take a live replica offline without deleting it.

## 10. Roll back one app

Cloud Shell, after a bad revision:

```bash
az containerapp revision list -n ca-forecast -g rg-bestontheplanet-uk-south -o table
az containerapp revision activate -n ca-forecast -g rg-bestontheplanet-uk-south --revision <the-older-name>
```

Use `ca-mcp` the same way. Or open the portal → **Container Apps** → the app → **Revisions and replicas** → activate the previous revision.

A code rollback is a revert of the git commit, then `terraform apply` again.

## 11. Tear it down

```bash
cd infra/azure
terraform destroy
```

That deletes `rg-bestontheplanet-uk-south` and everything this plan created: the two apps, the vault, the logs, Application Insights, the identity and the budget. It does not delete `cae-golf-assist` or `rg-ukgolfmap-uk-south`.

Key Vault stays in a soft-deleted state for 7 days. To reuse the name `kv-botp-uks-demo`:

```bash
az keyvault purge --name kv-botp-uks-demo
```

If destroy gets stuck, delete the resource group in the portal: **Resource groups** → `rg-bestontheplanet-uk-south` → **Delete**. Purge the vault afterwards if you need the name. Leave the golf group alone.

## 12. Point the website at the API

Do this only after `forecast_fqdn` exists and you have tried it. Until then the site does not change.

The button on **Try it live** reads the snapshot baked into the site. It calls Azure only when a build has both of these:

- `BOTP_FORECAST_API` set to exactly `on`
- `NEXT_PUBLIC_FORECAST_API` set to `https://` plus the forecast host name, with no path

The Monday Pages workflow does not set either. The Pages workflow is manual, and the schedule is off until you set the repository variable `BOTP_SCHEDULED_PAGES` to `true`. Even then it builds only when `data/live/track.json` or `services/forecast/snapshot/public.json` changed in the last 8 days. A normal week with no new scores does not spend the long build. Leave `BOTP_SCHEDULED_PAGES` unset.

`SITE_NOINDEX` stays on. Google Analytics still loads only after Accept.

## 13. Nightly refresh

Leave this off until the two apps are up and you have read the cost notes below. The default apply does not create the job.

When you turn it on, `caj-cricsheet-refresh` starts at 05:20 UTC, an hour before the Monday Pages check at 06:20 UTC. A run that finishes inside that hour is on `main` before the Monday checkout. The Monday workflow stays off unless `BOTP_SCHEDULED_PAGES` is `true`. One run does all of this:

1. Reads the latest `main` from GitHub, so it does not score the copy baked into the image.
2. Refreshes the Cricsheet zips and rebuilds `data/backtests/cricket.json`. Chess broadcasts come from Lichess, the same as `npm run live`.
3. Scores finished matches against the forecasts already locked. A hit or a miss and the log loss are written once. The locked probabilities are not edited.
4. Locks a forecast for each new fixture whose start is still ahead. Cricket fixtures still come from `data/live/admin-fixtures.json`. The job does not invent a fixture.
5. Writes `src/lib/forecasts/public-data.json`, `services/forecast/snapshot/public.json` and `src/lib/monitoring/calibration.json`. It does not retune, and it does not replace the published champion held-out figures on the track. Those stay the figures in the frozen backtest reports.
6. Commits those files when the scores, the fixtures, or the refreshed files actually changed. A run that only moves a timestamp does not commit. The author is `Grok Bot <damonshetty@users.noreply.github.com>`. The push is a fast-forward. If `main` moved, the job scores once more and tries again. It does not force-push.
7. Stops. It does not call the Cloudflare API. A commit that changes the public forecast files can start the Pages workflow, and only when you set the repository variable below.

The public pages stay probabilities only. The disclaimer stays "For demonstration only, not betting advice. 18+ if you gamble" and the link stays `https://www.begambleaware.org/`. `SITE_NOINDEX` stays on. The job does not set `BOTP_FORECAST_API`.

### Where the result is saved

Two places could hold the result.

**Commit to this repository.** A fine-grained personal access token, or a GitHub App, limited to `damonshetty/bestontheplanet`, with Contents read and write and nothing else. The token sits in Key Vault. The existing Pages workflow already builds the site from these files. There is no new Azure resource and no storage charge. The locked track stays in git, which is the record you already review.

**Azure Blob Storage that `ca-forecast` reads.** UK South Blob Storage, Hot LRS, is $0.0192 per GB-month, and writes are $0.059 per 10,000 operations (retail prices read on 1 Dec 2026). A few megabytes and one write a night is under one cent a month. The static site would still be stale, because Cloudflare Pages reads the repository, not a blob. The button on Try it live reads the baked file unless you also set `BOTP_FORECAST_API`. A blob would be a second copy of the track.

The job commits to the repository. Blob storage is not created. The site visitors see is the Pages snapshot of the committed files. `ca-forecast` keeps serving the snapshot baked into its image until you either push a new image or turn on the reload below, which reads the same committed file. It does not read a blob.

### What already runs, and how they share the track

Nothing in `.github/workflows` scores on a schedule. The only cron is the Monday Pages workflow, `20 6 * * 1`, and it does nothing until the repository variable `BOTP_SCHEDULED_PAGES` is exactly `true`. Even then it only builds, and only if `data/live/track.json` or `services/forecast/snapshot/public.json` changed in the last 8 days. It does not upload to Cloudflare. A manual run with `deploy` ticked does upload.

[docs/live/schedule.md](live/schedule.md) is a local command, not a server cron. If you or an assistant also run `npm run live` and commit, you are a second writer. The scoring itself is safe to repeat: an existing lock is not replaced, and an evaluation is written once. The git push is the part that can clash. While the Azure job is on, leave the track to the job. The job will not overwrite a commit that landed first. If both of you push in the same minute, one of you retries. Do not force-push.

Use one Pages switch. If the nightly job is on, set `BOTP_PAGES_ON_REFRESH` and leave `BOTP_SCHEDULED_PAGES` unset. If you would rather build on Monday only, leave `BOTP_PAGES_ON_REFRESH` unset and set `BOTP_SCHEDULED_PAGES`. Setting both builds twice on a Monday when the files changed.

### Tokens

Create these yourself. Do not put them in a file in the repository, and do not pass them with `-var` on the command line. `infra/azure/terraform.tfvars` is gitignored. Create it in Cloud Shell only.

Pick one writer.

**Personal access token.** GitHub → Settings → Developer settings → Fine-grained personal access tokens. Repository access: only `damonshetty/bestontheplanet`. Permissions: Contents, Read and write. No other permission. This token cannot start a workflow. Pages starts because of the commit, when the variable below is set, using the `GITHUB_TOKEN` already on the workflow.

**GitHub App.** A GitHub App installed on this repository only. Repository permission: Contents, Read and write. Nothing else. Note the App id and the installation id (the number in the installation URL). Generate a private key and download the PEM. The job mints a short-lived installation token each run. You do not paste an installation token into Key Vault.

The reload, if you want it, is a second fine-grained token. Same repository. Contents, Read only. Do not reuse the write token on `ca-forecast`. The public app must not hold a token that can push.

Key Vault names, created by apply when the matching switch is on:

| Secret name | When | What you typed |
| --- | --- | --- |
| `github-contents-write-token` | `nightly_writer = "pat"` | the Contents read-and-write token |
| `github-app-private-key` | `nightly_writer = "app"` | the App private key PEM |
| `github-contents-read-token` | `forecast_snapshot_reload = true` | the Contents read-only token |

The App id and the installation id are not secrets. They are plain settings. The private key and both tokens are Key Vault secrets, read by the managed identity. They are not plain environment values.

### Turn it on

The refresh image has to exist first. Section 7: set `BOTP_PUSH_IMAGES` to `true`, then run **Push images to GHCR**. That pushes the forecast image, the MCP image, and `ghcr.io/damonshetty/bestontheplanet-live:demo`.

Then, from `infra/azure` in Cloud Shell, with the same budget start you used before. Put the secrets in `terraform.tfvars` in Cloud Shell, not in git.

Personal access token:

```hcl
nightly_refresh_enabled     = true
nightly_writer              = "pat"
github_contents_write_token = "paste the token here"
```

GitHub App, instead of those two secret lines:

```hcl
nightly_refresh_enabled      = true
nightly_writer               = "app"
github_app_id                = "the app id"
github_app_installation_id   = "the installation id"
github_app_private_key       = "the PEM, with real line breaks"
```

Optional, so `ca-forecast` picks up the committed snapshot without a new image. Push the forecast image from this pull request first, or the running image will ignore the setting.

```hcl
forecast_snapshot_reload   = true
github_contents_read_token = "paste the read-only token here"
```

Leave both of those out to keep the baked snapshot.

```bash
terraform plan -var="budget_start=2026-12-01T00:00:00Z"
```

Read the plan. You want the job, and the Key Vault secret for the writer you chose. You do not want a storage account. You do not want a new Container Apps environment. Then:

```bash
terraform apply -var="budget_start=2026-12-01T00:00:00Z"
```

Pages. Repository → Settings → Secrets and variables → Actions → Variables. To deploy on the night a public file changes, add `BOTP_PAGES_ON_REFRESH` with value `true`. Leave it unset if you do not want a Pages build every such night. The long build is most of the $10 Actions budget if it runs every night. The arithmetic is under Actions minutes below. A night that only refreshes `data/backtests/cricket.json` does not start Pages. CI does not start for a commit that only touches the score files. A pull request still runs CI.

`main` has to accept the push. If a ruleset blocks the token, allow this token or this GitHub App to push to `main`, or the job will fail and commit nothing.

### Turn it off

In the Cloud Shell `terraform.tfvars`:

```hcl
nightly_refresh_enabled  = false
nightly_writer           = ""
forecast_snapshot_reload = false
```

Apply again. That removes the job and the Key Vault secrets this section created. It does not delete the golf map, and it does not delete commits already on `main`. Then delete the repository variable `BOTP_PAGES_ON_REFRESH`, or set it to anything other than `true`. The next morning nothing runs and nothing deploys.

To stop Pages but keep the nightly commit, delete `BOTP_PAGES_ON_REFRESH` and leave the job. The files still land on `main`. Deploy from the Actions tab when you want the site updated, with `deploy` ticked.

## Keeping a replica warm

`az containerapp update --min-replicas 1` keeps a replica running so an interviewer does not wait for a cold start. Terraform does not know about that manual change. `min_replicas` defaults to 0, and both `ca-forecast` and `ca-mcp` use it. The next `terraform apply` sets the minimum back to 0 unless the gitignored `infra/azure/terraform.tfvars` says otherwise.

Two choices. Use one of them.

Always on, including overnight:

```hcl
min_replicas = 1
```

Daytime only, 07:00 to 23:00 UK time (the end is the start of the off period), then scale to zero overnight:

```hcl
min_replicas  = 0
daytime_warm  = true
```

`daytime_warm` adds a cron scale rule (`Europe/London`, `0 7 * * *` to `0 23 * * *`, one replica) and keeps the normal HTTP rule (10 concurrent requests, which is Azure's default). The replica count is whichever rule asks for more, then clamped between the minimum and the maximum of 1. During the day the cron rule asks for 1 even with no traffic. Overnight it asks for 0, and a real request can still wake one replica through the HTTP rule.

Do not set both `min_replicas = 1` and `daytime_warm = true`. The minimum is a floor for every hour, so the cron rule cannot go below it and the app stays up overnight. `terraform plan` stops with that combination. The working `ghcr_token` reminder still applies to that apply: use the token you set with `az containerapp registry set`.

## What it should cost

These are list prices, not a quote. Azure retail prices for UK South were read on 1 Dec 2026 from `https://prices.azure.com/api/retail/prices`. The free amounts are from the pricing pages.

| Piece | What the price list says | At this size |
| --- | --- | --- |
| Container Apps, consumption, minimum 0 | First 180,000 vCPU-seconds, 360,000 GiB-seconds and 2 million requests each month are free, per subscription. After that, UK South active use is $0.000034 per vCPU-second and $0.000004 per GiB-second. Scale to zero is not billed. | Two apps at 0.25 vCPU and 0.5 GiB asleep. Compute is $0 until someone calls them. |
| The existing environment | Not created here. A consumption environment has no standing fee of its own. | $0 added for the environment. |
| Log Analytics and Application Insights | Analytics Logs ingestion in UK South is $2.88 per GB. The first 5 GB each month per billing account are free. Application Insights bills through that workspace. | Daily cap is 0.1 GB, so a full month of hitting the cap is about 3 GB. That fits in the 5 GB allowance if the golf map logs have not already used it. The allowance is shared by the billing account. The cap is what stops a noisy day. |
| Key Vault | $0.03 per 10,000 operations. | A handful of secret reads when a replica starts. Well under $1. |
| Managed identity | No charge. | $0. |
| Budget alert | The alert itself is not a billed resource. | $0. |
| Nightly job | Off unless section 13 is applied. See the figures under "Nightly job, once it is on". | $0 while it is off. |
| Azure OpenAI | Not configured. | $0. |

Sources:

- [Container Apps pricing](https://azure.microsoft.com/en-gb/pricing/details/container-apps/) and [billing](https://learn.microsoft.com/en-us/azure/container-apps/billing)
- [Azure Monitor pricing](https://azure.microsoft.com/en-gb/pricing/details/monitor/) and [Application Insights billing](https://learn.microsoft.com/en-us/azure/azure-monitor/app/application-insights-faq)
- [Key Vault pricing](https://azure.microsoft.com/en-gb/pricing/details/key-vault/)
- [Managed identities](https://learn.microsoft.com/en-us/entra/identity/managed-identities-azure-resources/overview) (no separate fee)
- Retail meter prices, UK South, 1 Dec 2026, `https://prices.azure.com/api/retail/prices`

### Two apps left on (`min_replicas = 1`)

Prices below are the UK South retail meters read on 1 Dec 2026 from `https://prices.azure.com/api/retail/prices` (`armRegionName eq 'uksouth'`). They have been the current meters since 2022-06-01:

- Standard vCPU Idle Usage: $0.000004 per second
- Standard Memory Idle Usage: $0.000004 per GiB-second
- Standard vCPU Active Usage: $0.000034 per second

The free grant is one pool for the whole subscription, not per app: 180,000 vCPU-seconds, 360,000 GiB-seconds and 2 million requests a month ([Container Apps pricing](https://azure.microsoft.com/en-gb/pricing/details/container-apps/), [billing](https://learn.microsoft.com/en-us/azure/container-apps/billing)). `cae-golf-assist` is in that same subscription, so the golf map spends the same grant. Requests from an interview stay inside the 2 million.

A 30-day month is 30 × 24 × 3,600 = 2,592,000 seconds. Both apps, one replica each, 0.25 vCPU and 0.5 GiB, running the whole time:

- vCPU-seconds = 2 × 0.25 × 2,592,000 = 1,296,000
- GiB-seconds = 2 × 0.5 × 2,592,000 = 2,592,000

That is 1,296,000 / 180,000 = 7.2 times the free vCPU grant, and 2,592,000 / 360,000 = 7.2 times the free memory grant. The grant does not cover two always-on apps of this size.

Idle rate, if the grant is already used up by the golf map or anything else:

- vCPU: 1,296,000 × 0.000004 = $5.184
- memory: 2,592,000 × 0.000004 = $10.368
- together: $15.552

Idle rate, if nothing else on the subscription uses the grant, so these two apps take it first:

- vCPU: (1,296,000 − 180,000) × 0.000004 = 1,116,000 × 0.000004 = $4.464
- memory: (2,592,000 − 360,000) × 0.000004 = 2,232,000 × 0.000004 = $8.928
- together: $13.392

A 31-day month is 2,678,400 seconds, so the same idle sum is $16.0704 with no grant left and $13.9104 if these apps take the whole grant. Any second Azure treats as active (a request, or CPU above 0.01 vCPU) is $0.000034 per vCPU-second instead of $0.000004. A quiet interview month is mostly the idle figure.

A rough "$10 to $12 a month" for both apps always on is low against these meters. The checked idle total is **$13.392** if the free grant is still entirely available, and **$15.552** for a 30-day month if the golf map (or anything else on the subscription) has already used the grant.

### Daytime only (`daytime_warm = true`, `min_replicas = 0`)

07:00 to 23:00 is 16 hours. A 30-day month of that window is 30 × 16 × 3,600 = 1,728,000 seconds. Both apps:

- vCPU-seconds = 2 × 0.25 × 1,728,000 = 864,000
- GiB-seconds = 2 × 0.5 × 1,728,000 = 1,728,000

Idle rate if the grant is already used:

- vCPU: 864,000 × 0.000004 = $3.456
- memory: 1,728,000 × 0.000004 = $6.912
- together: $10.368

Idle rate if these two apps take the whole grant:

- vCPU: (864,000 − 180,000) × 0.000004 = 684,000 × 0.000004 = $2.736
- memory: (1,728,000 − 360,000) × 0.000004 = 1,368,000 × 0.000004 = $5.472
- together: $8.208

A rough "$7 to $8 a month" is only close to the lower figure, and only when nothing else has spent the grant. If the golf map has already used it, the same 16-hour days are **$10.368**. Overnight seconds are not in these totals. A request overnight is billed at the active rate for the time that replica is awake, which this idle sum does not include.

The retail meters are US dollars. The budget on `rg-bestontheplanet-uk-south` is 10 in the subscription's billing currency, with mail at 80% and at 100%. The budget does not stop the apps, and it does not include the golf map's own resource group. If this subscription bills in US dollars, an always-on idle month ($13.39 to $15.55) is above that budget of 10, so the alert should fire. A daytime-only month is about $8.21 if the grant is free for these apps, which can sit under 10, or $10.37 if the grant is already gone, which meets the 100% alert. If the subscription bills in another currency, Azure converts the dollar list price. Look at the currency in Cost Management rather than treating 10 as pounds. This is list price, not a quote.

### Nightly job, once it is on

The job is 0.5 vCPU and 1 GiB. Container Apps jobs are billed as active use for the seconds they run. UK South retail meters, read on 1 Dec 2026 from `https://prices.azure.com/api/retail/prices` (`armRegionName eq 'uksouth'`), same meters as the table above, effective since 2022-06-01:

- Standard vCPU Active Usage: $0.000034 per second
- Standard Memory Active Usage: $0.000004 per GiB-second

The free grant is one pool for the subscription: 180,000 vCPU-seconds and 360,000 GiB-seconds a month. `cae-golf-assist` is in that same subscription, so the golf map spends the same grant. The two always-on apps in the section above use 1,296,000 vCPU-seconds in a 30-day month, which is 7.2 times the grant. Daytime-only is 864,000 vCPU-seconds, which is also more than the grant. If either of those is applied, or the golf map has already used the grant, the job is billed in full.

A planning figure is 20 minutes a night. A 30-day month of that is 20 × 60 × 30 = 36,000 seconds.

- vCPU-seconds = 0.5 × 36,000 = 18,000
- GiB-seconds = 1 × 36,000 = 36,000
- vCPU: 18,000 × 0.000034 = $0.612
- memory: 36,000 × 0.000004 = $0.144
- together: **$0.756**

The replica timeout is 60 minutes. If every night ran that long: 60 × 60 × 30 = 108,000 seconds, so 54,000 vCPU-seconds and 108,000 GiB-seconds.

- vCPU: 54,000 × 0.000034 = $1.836
- memory: 108,000 × 0.000004 = $0.432
- together: **$2.268**

If nothing else on the subscription has used the grant, 18,000 and 36,000 sit inside 180,000 and 360,000, and the job's compute is $0. Do not plan on that. The golf map shares the grant, and the always-on apps from the warm-replica change already sit over the budget of 10 by themselves ($13.392 if they take the whole grant, $15.552 if the grant is already gone). Adding the job does not pull those apps back under 10. The job on its own, with the grant already gone, is under a dollar at 20 minutes and about $2.27 at the timeout.

There is no storage account. GitHub holds the files. That charge is $0.

Blob Storage was the other place the files could have gone. UK South Blob Storage, Hot LRS, data stored, is $0.0192 per GB-month (retail meter, effective 2016-10-01, still the price on 1 Dec 2026). Writes are $0.059 per 10,000 operations. 0.01 GB × 0.0192 = $0.000192 a month, and 30 writes is far under 10,000 operations, so the blob would be under one cent. It is not used. The reason is the static site, not the price. Pages reads the repository. A blob would not update bestontheplanet.org, and it would be a second copy of the track.

These are list prices in US dollars, not a quote. The budget on the resource group is 10 in the subscription's billing currency.

## Actions minutes

The account has a $10 Actions budget. GitHub's published price for a private-repository Linux minute is $0.008 ([Actions billing](https://docs.github.com/en/billing/managing-billing-for-github-actions/about-billing-for-github-actions)). The image push does not run on a push to the repository. CI does not run when a commit only touches the score files (`data/live/**`, the two backtest files, the forecast snapshot, and `src/lib/forecasts/public-data.json`). A pull request still runs CI.

Pages does not deploy on an ordinary push. It deploys on a push that changes `data/live/track.json`, `services/forecast/snapshot/public.json`, or `src/lib/forecasts/public-data.json` only when the repository variable `BOTP_PAGES_ON_REFRESH` is exactly `true`. Leave it unset. A quiet night that only refreshes the cricket file does not start it. If you do set the variable, and a snapshot build takes 30 minutes, 30 nights is 900 minutes. 900 × $0.008 = $7.20, which is most of the $10 before any other workflow runs. The Monday schedule still only checks out the repository and stops, unless `BOTP_SCHEDULED_PAGES` is `true` and there are new scores, and that Monday run builds an artifact rather than uploading. Use one switch, not both. The Terraform CI job runs `terraform fmt`, `terraform validate`, and `terraform test` (a plan against a mock provider). It does not log in to Azure and it does not run `terraform plan` against the subscription. The check job also dry-runs the refresh. That dry run has no token and does not push.
