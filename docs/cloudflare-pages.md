# Cloudflare Pages for v1

This is the static snapshot (option B). The code default allowlist is `/`, `/methodology` and `/about`. `/methodology` also covers everything under it. Every other page stays `noindex, nofollow`. Do not point the domain until you have looked at a deployment and said yes. Nothing in the repository creates a Cloudflare account or an API token. A deploy creates the Pages project `bestontheplanet` only if it is not already there.

The folder to publish is `static-export/`. It includes `_headers` and `404.html`. `_headers` sets `X-Robots-Tag: noindex, nofollow` on `/*`, then `! X-Robots-Tag` removes that header for each allowlisted path (`/`, `/methodology` and `/methodology/*`, `/about` and `/about/*`, plus `/index.html`). `/robots.txt` is `Allow: /` plus the sitemap, so a crawler can fetch a noindex page and read its meta tag. `/sitemap.xml` lists the allowlisted URLs that pass the content gates. Pages serves `404.html` for unknown paths such as `/snooker`, so no `_redirects` file is required.

To index a ranking section later, set `INDEXABLE_PATHS=/,/methodology,/about,/cricket` or `INDEXABLE_PATHS=/,/methodology,/about,/cricket,/chess` for the snapshot build and upload again. That variable replaces the code default, so keep `/`, `/methodology` and `/about` in the list. `SITE_NOINDEX=all` (or `true`) forces every page, including `/`, back to noindex. See [adr/0007-noindex-until-launch.md](adr/0007-noindex-until-launch.md).

## 1. Create the project

In the Cloudflare dashboard: Workers & Pages, Create, Pages, Upload assets (Direct Upload).

Name the project `bestontheplanet`. The expected URL is `https://bestontheplanet.pages.dev`. Creating the project in the dashboard without uploading a folder is enough. If that empty project is not stored yet, the workflow deploy step creates it. You do not need to upload a placeholder folder first.

## 2. Put the snapshot in the project

Two ways. Either is enough.

### Drag and drop

On your PC, after the Docker preview is up and the log says the site is ready:

```powershell
docker compose -f docker-compose.preview.yml exec -e SITE_URL=https://bestontheplanet.org app npm run export:public
```

That writes `static-export` next to the compose file. In the Pages project, Upload, and drag that folder in. Drag the folder itself, not a zip.

Or download the `static-export` artifact from a workflow run (below, with deploy left off) and drag that folder in.

### Workflow

GitHub, Actions, **Deploy static site to Cloudflare Pages**, Run workflow.

Inputs:

| Input | Meaning |
| --- | --- |
| `site_url` | Public origin, no trailing slash. Default `https://bestontheplanet.org`. |
| `deploy` | Default false. False builds the snapshot and stores it as an artifact. True also uploads it to the Pages project. |

Leave `deploy` off until the two secrets below exist. Download the artifact from the run if you want to drag it in yourself.

A scheduled or non-dry-run chess lock check that pushes a new lock, score, or void to `main` calls this workflow and uploads the snapshot. A quiet chess check does not. Code merges to `main` do not deploy on their own; use **Run workflow** for those. The Monday schedule stays off until `BOTP_SCHEDULED_PAGES` is exactly `true`, and even then it only builds. A push of the public forecast files deploys only when `BOTP_PAGES_ON_REFRESH` is exactly `true`. Leave both variables unset unless you want those extra builds.

The cricket files are downloaded from Cricsheet during the run. The request uses a named user agent, retries, and a timeout, and it refuses the file unless the response is HTTP 200 and a real zip. GitHub caches a good download for the calendar week. If the download is an HTML block page or a truncated file, the run uses the small extract committed in `data/licensed/cricsheet/` (men's international matches from 1 November 2025, ODC-By, about 3.6MB) instead of failing. That extract does not include matches published after 25 November 2026. The full packs are about 48MB together, so they are not committed. Chess is not downloaded in this step: the CC0 Lichess games are already in `data/backtests/chess.json`.

## 3. API token

Only needed for `deploy` = true.

Cloudflare dashboard, My Profile, API Tokens, Create Token, Custom token.

- Permissions: Account > Cloudflare Pages > Edit. Nothing else.
- Account resources: the account that owns the Pages project.

Copy the token once. It is not stored in git.

The account id is on the Workers & Pages overview, in the right-hand column.

## 4. GitHub secrets

Repository, Settings, Secrets and variables, Actions, New repository secret. Two secrets:

| Name | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | The token from the previous step. |
| `CLOUDFLARE_ACCOUNT_ID` | The account id. |

If either is missing, a run with `deploy` true stops before it talks to Cloudflare and names the missing secret.

## 5. Deploy from GitHub

Actions, **Deploy static site to Cloudflare Pages**, Run workflow. Set `deploy` to true. Leave `site_url` as `https://bestontheplanet.org` unless you are checking a different origin.

The run builds the rankings from the licensed import, exports the folder, smokes it, and uploads the artifact. When `deploy` is true it then creates the project if needed and uploads the folder. "Already exists" is treated as success. Any other create error stops the run.

```text
npx wrangler pages project create bestontheplanet --production-branch main
npx wrangler pages deploy static-export --project-name=bestontheplanet --branch=main
```

## 6. Custom domain

Do this only when you want the domain to move. Add the domain in the Pages project first (Custom domains, Set up a domain, `bestontheplanet.org` and `www`). Pages will offer a certificate after the DNS it asks for is in place.

### A. Move DNS to Cloudflare

This is the route where both the apex and `www` work without a forwarder.

1. Write down every existing GoDaddy DNS record you still need, especially MX and TXT (email, and any ownership records).
2. On the Cloudflare free plan, add the site and let it scan records. Compare with your list and put back anything it missed.
3. Cloudflare shows two nameservers. At GoDaddy, change the domain's nameservers to those two. Do not delete the domain at GoDaddy.
4. In Pages, add `bestontheplanet.org` and `www.bestontheplanet.org`. On Cloudflare DNS, the apex and `www` can both point at the Pages project. Cloudflare flattens the apex.

### B. Keep GoDaddy DNS

1. `www` is a CNAME to `bestontheplanet.pages.dev`. That is the expected hostname for this project. Confirm it in the dashboard before you save the record.
2. GoDaddy cannot put a CNAME on the apex. Use GoDaddy domain forwarding to send `bestontheplanet.org` to `https://www.bestontheplanet.org`.
3. Add both names as custom domains in the Pages project so the certificate covers `www`. The apex itself is only a forwarder in this route.

Remove any old A or AAAA records for the names you change.

## 7. Roll back

Workers & Pages, the project, Deployments. Open the previous deployment and choose Rollback. That deployment becomes the live one. The later deployment is kept, so you can roll forward again the same way.

## 8. Refresh the rankings

The published files do not read the database. A chess lock, score, or void that the 30-minute check commits to `main` refreshes them automatically. For a code change, or for a local score commit, run **Deploy static site to Cloudflare Pages** again. `deploy` true publishes the new snapshot. `deploy` false only refreshes the downloadable artifact.

A drag-and-drop refresh is the same PowerShell export as in step 2, then upload the new folder. Pages keeps the previous deployment, so the rollback in step 7 still works.
