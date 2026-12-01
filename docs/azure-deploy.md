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
- `caj-cricsheet-refresh` is absent. The nightly job is off.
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

That workflow does not run on a git push. CI still builds the images on the runner and does not push them. Push the images before you expect the apps to start, or the first revision will fail to pull `ghcr.io/damonshetty/bestontheplanet-forecast:demo` and `ghcr.io/damonshetty/bestontheplanet-mcp:demo`.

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

Leave `nightly_refresh_enabled` false. Setting it to true adds a Container Apps job, `caj-cricsheet-refresh`, at 06:20 UTC, which would run `npm run live`. That image is not built or pushed by the image workflow. The job's disk is thrown away when it finishes, so it does not update the website or the snapshot the apps are serving. Keep scoring on your machine with `npm run live`, then commit, the way [docs/live/schedule.md](live/schedule.md) describes.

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
| Nightly job | Off, so it does not run. | $0. |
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

## Actions minutes

The account has a $10 Actions budget. The image push does not run on a push to the repository. The Pages deploy does not run on a push either. Its Monday schedule only checks out the repository and stops, unless `BOTP_SCHEDULED_PAGES` is `true` and there are new scores. The Terraform CI job runs `terraform fmt`, `terraform validate`, and `terraform test` (a plan against a mock provider). It does not log in to Azure and it does not run `terraform plan` against the subscription.
