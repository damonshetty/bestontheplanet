# Deploy runbook

This is a plan only. Nothing here has been applied. Do not sign up, spend money, change DNS, or deploy live until Damon has said yes to the host, the price, and the live switch.

`npm start` runs a custom production server (`server.mjs`), not `next start`. The server reads `PORT` (and falls back to 4317) and binds `0.0.0.0`. Hosts that set `PORT` for you, including Render and Railway, can use `npm start` as the start command after `npm run build`.

The Cloudflare Pages snapshot leaves `SITE_NOINDEX` unset, so the code default allowlist applies: `/`, `/methodology` and `/about`. `/methodology` also covers its sub-pages. Set `SITE_NOINDEX=all` (or `true`) to force every page noindex again. Add a section with `INDEXABLE_PATHS=/,/methodology,/about,/cricket` or include `/chess` the same way. Keep `BOTP_READONLY=on`. Never commit `.env` files or secrets.

## Hosts

Prices below are the current published figures, checked on 16 November 2026 (Europe/London). They are listed in the currency the host publishes (US dollars). Card charges in pounds will follow the card rate on the day.

### Render

- Docs: [Web services](https://render.com/docs/web-services), [custom domains](https://render.com/docs/custom-domains), [DNS for other providers](https://render.com/docs/configure-other-dns), [pricing](https://render.com/pricing).
- Workspace: Hobby is $0 plus compute. Custom domains are included (two on Hobby).
- Compute: a Free instance ($0, 512 MB) spins down when idle, which is a poor fit for a portfolio site someone might visit after a quiet week.
- Smallest always-on instance: **$7/month**, listed as “Less than 1 CPU”, 512 MB RAM, plan id `0.5c-512mb`. 512 MB may be tight for Next.js and Payload together.
- Smallest instance that is likely to fit comfortably: **$25/month**, 1 CPU and 2 GB RAM.
- Build command: `npm ci && npm run build`. Start command: `npm start`.
- Set `TRUSTED_PROXY=on` only if Render is overwriting `x-forwarded-for`.

### Railway

- Docs: [public networking](https://docs.railway.com/networking/public-networking), [working with domains](https://docs.railway.com/networking/domains/working-with-domains), [plans](https://docs.railway.com/pricing/plans), [pricing](https://railway.com/pricing).
- Smallest paid plan that stays up: **Hobby, $5/month**. That fee is also $5 of included usage. RAM is billed at $10/GB/month and CPU at $20/vCPU/month; if the app needs more than the included $5, the bill is the usage total (the $5 is a floor, not a cap).
- Free has $1 of credit a month and is not a reliable public host.
- Hobby allows two custom domains per service, enough for the apex and `www`.
- Start command: `npm start`. Railway sets `PORT`.
- Railway does not publish a static IP, so an `A` record is not supported.

### Supabase (Postgres)

- Docs: [pricing](https://supabase.com/pricing), [database-only cost](https://supabase.com/kb/faqs/platform/database-only-cost).
- **Free plan: $0/month**, 500 MB database, two active projects, 5 GB egress. Projects **pause after one week of inactivity**. A paused database would take the site down, so Free is only safe for a staging copy you are happy to wake by hand.
- If the site must stay up without a weekly visit, the published paid floor is **Pro, from $25/month**, which includes $10 of Micro compute and does not pause.
- Use the direct connection (port 5432) or the session pooler. Do not use the transaction pooler (port 6543): Payload uses prepared statements and migrations.
- Set `DATABASE_SSL=true` for Supabase.

A reasonable staging combination, if agreed, is Render or Railway for the app and Supabase Free for the database, with a reminder that Free can pause. A live combination that stays up would replace Free with Pro, or another always-on Postgres, and use at least the $7 Render instance or Railway Hobby (budgeting for possible usage above $5).

## Environment variables

Copy `.env.example`. Required on a host:

| Variable | Notes |
| --- | --- |
| `DATABASE_URL` | Postgres URL. Never commit it. |
| `DATABASE_SSL` | `true` on Supabase. |
| `PAYLOAD_SECRET` | Long random string. |
| `PAYLOAD_DB_PUSH` | Keep `false`. Schema changes go through reviewed migrations after a backup. |
| `SITE_URL` | Public URL, no trailing slash, for example `https://bestontheplanet.org`. |
| `SITE_NOINDEX` | Kill switch. `all` or `true` noindexes every page. Leave unset on the Pages snapshot so the code default (`/`, `/methodology`, `/about`) or `INDEXABLE_PATHS` can be indexed. `false` is a public build and also needs `OPERATOR_NAME` and `OPERATOR_EMAIL`. |
| `BOTP_READONLY` | Keep `on`. |
| `BOTP_ENABLED_SPORTS` | `chess,cricket` for the agreed launch scope. |
| `BOTP_PUBLIC_RESULTS` | `off`. |
| `BOTP_PUBLIC_WIDGET` | `off`. |
| `BOTP_REVIEWER_CREDIT` | `off`. |
| `BOTP_PUBLIC_FORECASTS` | `on` in the static Pages build (forecast pages baked from repo files; there is no API in the static copy). `off` on any server build, where `on` would also open anonymous reads of forecast rows. |
| `OPERATOR_NAME` | Real name, only when a public build is intended. |
| `OPERATOR_EMAIL` | Real contact email, only when a public build is intended. |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | For `npm run seed` on a fresh database. |
| `PORT` | Set by the host. `npm start` honours it. |
| `TRUSTED_PROXY` | `on` only behind a proxy that overwrites `x-forwarded-for`. |

Do not put real secrets in git, in this file, or in screenshots.

## DNS at GoDaddy for bestontheplanet.org

Do not apply these until Damon has agreed the host and is ready to point the domain. Add the records in the GoDaddy DNS panel for `bestontheplanet.org`. Remove any `AAAA` records for the names you change. Values in italics are issued by the host after the service exists; they cannot be invented in advance.

### If the app is on Render

Follow [Render's custom domain docs](https://render.com/docs/custom-domains) and [DNS for other providers](https://render.com/docs/configure-other-dns). GoDaddy does not offer `ALIAS`/`ANAME`, so use the documented `A` record for the apex:

| Type | Name | Value |
| --- | --- | --- |
| A | `@` | `216.24.57.1` (Render's published load-balancer IP) |
| CNAME | `www` | *your-service*`.onrender.com` (from the Render dashboard) |

Render will also issue and renew TLS certificates after you verify the domain in its dashboard. Adding `www` usually adds the apex as well, or the other way around, and one redirects to the other.

### If the app is on Railway

Follow [Working with domains](https://docs.railway.com/networking/domains/working-with-domains). Railway gives you a `CNAME` target such as `g05ns7.up.railway.app` and a `TXT` ownership record. **Both are required.** Railway does not publish a static IP.

| Type | Name | Value |
| --- | --- | --- |
| CNAME | `www` | *the CNAME target Railway shows* |
| TXT | *the name Railway shows* | *the TXT value Railway shows* |

GoDaddy is on Railway's list of providers that do **not** support CNAME flattening or `ALIAS` at the apex. So `bestontheplanet.org` itself cannot be a CNAME there. Two documented options:

1. Point `www` as above, and use GoDaddy's domain forwarding to send the apex to `https://www.bestontheplanet.org`.
2. Railway's own workaround: change the domain's nameservers to Cloudflare, then add the apex as a flattened CNAME plus the TXT record, as in their docs.

Do not change nameservers or forwarding until Damon has said yes.

A local Docker Desktop preview of this same v1 setup, including the licensed import, is in [local-preview.md](local-preview.md). That preview is not a deploy.

## Staging first

1. Take a backup (below).
2. Create a staging service and a staging database (Supabase Free is fine here).
3. Set the environment from the table above, with a staging `SITE_URL` and `BOTP_READONLY=on`. For a private Node staging host set `SITE_NOINDEX=true`. For the Pages snapshot leave `SITE_NOINDEX` unset.
4. Run `npm ci`, `npm run build`, and `npm start` on the host, or let the host do that from `main`. Next.js is pinned to 16.4.6 so a vulnerable 16.4.3 release does not stop the build. The security check stays on (`experimental.agentUpgrade` is `security`).
5. Restore a copy of the local rankings database, or run `npm run seed`, `npm run clear-demo`, `npm run import:licensed -- --enable --commit`, then `npm run recompute -- --category chess` and `npm run recompute -- --category cricket`.
6. Check the staging URL by hand: home, `/chess`, `/cricket`, `/about`, `/methodology`, `/privacy`, `/terms`. Confirm `/snooker`, `/darts` and `/formula-1` are 404. On the Pages snapshot the homepage, `/about` and `/methodology` (including `/methodology/forecasting`, `/methodology/backtests` and the published method pages) have no `noindex` meta. `/chess`, `/cricket`, a player page, `/privacy` and `/terms` still do. `/robots.txt` allows `/`. `/sitemap.xml` lists the allowlisted URLs that pass the content gates. A host with `SITE_NOINDEX=true` still noindexes every page.
7. Only after that review, and an explicit yes, point DNS and put a live service in front of a database that will not pause.

## Backups

Before every deploy or migration:

1. Dump the database: `pg_dump -Fc --no-owner --no-acl "$DATABASE_URL" -f botp-YYYYMMDD-HHMM.dump`.
2. Check it: `pg_restore -l botp-YYYYMMDD-HHMM.dump >/dev/null` and `sha256sum botp-YYYYMMDD-HHMM.dump | tee botp-YYYYMMDD-HHMM.dump.sha256`.
3. Copy the dump, the sha256 file, and a backup of `.env` to the operator's PC at `%USERPROFILE%\Documents\BestOnThePlanet-Backups`. That copy is done from the user's machine later; this box cannot see that folder.

Keep at least the latest good dump on the PC before any live change.

## Rollback

1. Point DNS back at the previous host, or redeploy the last known-good image/commit, depending on what failed.
2. If the database was changed, restore the last good dump (`pg_restore --clean --if-exists --no-owner --no-acl`) after confirming the sha256 still matches.
3. Confirm `SITE_NOINDEX` is whatever that host should be using. `all` or `true` hides every page. Unset means the allowlist (`/`, `/methodology` and `/about`, unless `INDEXABLE_PATHS` says otherwise).
4. Tell Damon what was rolled back and which backup was used.

A failed staging deploy should be rolled back or discarded without touching the live domain.

## Static snapshot

This runbook's host path is the Node server (`npm start`) plus Postgres. A separate trial of publishing the public pages as files, with no server or database at request time, is written up in [static-export.md](static-export.md). That trial is not the v1 deploy. Do not point DNS at it until Damon has said yes.
