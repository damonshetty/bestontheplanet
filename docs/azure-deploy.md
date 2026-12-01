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
- Each app is 0.25 vCPU, 0.5 GiB, minimum 0 replicas, maximum 1.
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

Replicas are already minimum 0 and maximum 1. Idle apps scale to zero without the kill switch. The switch is how you take a live replica offline without deleting it.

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

## What it should cost

These are list prices, not a quote. Azure retail prices for UK South were read on 1 Dec 2026 from `https://prices.azure.com/api/retail/prices`. The free amounts are from the pricing pages.

| Piece | What the price list says | At this size |
| --- | --- | --- |
| Container Apps, consumption | First 180,000 vCPU-seconds, 360,000 GiB-seconds and 2 million requests each month are free, per subscription. After that, UK South active use is $0.000034 per vCPU-second and $0.000004 per GiB-second. Scale to zero is not billed. | Two apps at 0.25 vCPU and 0.5 GiB, minimum 0. Idle is $0. The free grant covers about 200 hours of one app at that size (100 hours each if both are awake). A few clicks a day stay inside the grant. |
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

A replica left running all month would use up the free grant and then cost on the order of tens of dollars for both apps together. That is why the apps scale to zero, why the maximum is one replica, and why the budget mail exists. At the intended size (asleep unless someone calls them) this should sit inside the free allowances. It is not a promise from Azure, and the golf map's own logs share the 5 GB log allowance.

## Actions minutes

The account has a $10 Actions budget. The image push does not run on a push to the repository. The Pages deploy does not run on a push either. Its Monday schedule only checks out the repository and stops, unless `BOTP_SCHEDULED_PAGES` is `true` and there are new scores. The new CI job runs `terraform fmt` and `terraform validate` only.
