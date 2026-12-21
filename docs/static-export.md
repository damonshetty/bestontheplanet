# Static export trial

This is a local experiment. No Cloudflare account was created, no DNS was changed, and nothing here was deployed.

Verdict: **yes for the v1 read-only pages, no for the app as a whole.**

The public pages (home, chess, cricket, about, methodology, privacy, terms, and the pages linked from them) can be rendered to a folder and served with no Node process and no database. The same launch smoke checks pass against that folder. Search results, the admin, the API, and anything that posts back to the server do not survive the snapshot. Rankings change only when someone rebuilds and exports again.

`output: 'export'` in Next.js is not a usable path for this app. The working approach is a crawler that saves the HTML the normal production server already renders.

## What was tried

### Next.js `output: 'export'`

A one-off build with `output: 'export'` (and a separate `distDir`, since reverted) does not finish.

- Next warns that `headers()` in `next.config.ts` does not apply to an export, so `X-Robots-Tag` would not be set that way.
- The build then stops: `/robots.txt` is a dynamic route and is not marked `force-static`.
- That is the first hard error. The app would also fail the documented export rules after it: the root layout is `force-dynamic`, `[slug]` routes have no `generateStaticParams`, `src/proxy.ts` is a proxy, and Payload's `/api` and `/admin` routes need a server. See the Next.js static export guide shipped with this version (`node_modules/next/dist/docs/01-app/02-guides/static-exports.md`).

The normal `npm run build` / `npm start` path is unchanged.

### Crawler export

`npm run export:public` fetches the running site and writes `static-export/`. It follows normal links and the command-palette links stored in the page. It does not save `/admin`, `/api`, `/predictions`, `/widgets`, `/log-a-result`, `/propose-a-category`, `/contributors`, or `/embed`.

On 27 Nov 2026, after the licensed chess and cricket import, against the local v1 server (`BOTP_STATIC_EXPORT=on`, forecasts off, noindex on):

| | |
| --- | --- |
| Routes saved | 400, which is the crawler’s cap. The chess board in this folder has 11 ranked rows. The cricket page was rendered from a recompute that only loaded 5,000 of 13,874 results, so it shows 168 ranked rows. A later recompute pages through every result; the Docker preview’s cricket board has 1,139 ranked. Not every linked person page fits under the cap. |
| JS/CSS/font assets | 22 |
| Files on disk | 424, including `_headers` and `404.html` |
| Size | 123,940,645 bytes (about 118 MiB) |

`npm run serve:static -- static-export 4321` serves that folder with clean URLs and applies `_headers`. `npm run smoke:launch -- --base-url http://127.0.0.1:4321 --mode static --static-dir static-export` passed.

Checked on that server:

- 200: `/`, `/chess`, `/cricket`, `/about`, `/methodology`, `/privacy`, `/terms`
- 404: `/snooker`, `/darts`, `/formula-1`, `/predictions`, `/admin`, `/api/predictions`
- Every saved HTML page has `<meta name="robots" content="noindex, nofollow">`
- `_headers` sets `X-Robots-Tag: noindex, nofollow` for `/*`, and the static server sends that header
- `/robots.txt` is `Disallow: /`
- `/sitemap.xml` has no `<loc>`
- Privacy, terms, and about say “A public contact email will appear here before the site is opened to search engines.” The placeholder operator values are not printed.
- No `PAYLOAD_SECRET`, admin password, or `postgres://` URL in the saved pages or JS

## What works

- Direct loads of the saved URLs: the ranking shell, chess, cricket, method pages, about, privacy, terms, changelog, quizzes and games.
- **Compare.** Every `/compare?p=…` address gets the same saved HTML. In the static copy the page reads the picks from the address and fetches `/compare-data/<sport>/<person>.json` for each player, then draws the same sheet the server draws. The forecast section stays off, as it is on the server.
- **Daily games.** The puzzle is built at export time for that UK date. On a later day the browser reads `/play-data/boards.json` and builds that day's puzzle with the same seeded rules.
- **404 page.** `404.html` is a self-contained page-not-found page that links home, to each public ranking and to the method page.
- The “ask search engines not to index this” banner, because `SITE_NOINDEX` was on when the server rendered the HTML.
- The command palette’s catalogue is embedded in each page, so a direct load can offer those links if the client JavaScript hydrates. Hydration was not clicked through in a browser; the JS files are present and return 200.
- Disabled sports, predictions, admin, and API URLs 404, using the saved `404.html`.

## What does not work

- **Search results.** `/search` is a static form. `/search?q=chess` returns that same empty form. The static server ignores the query string. There is no database to search.
- **Client-side Next navigations.** A request with the RSC header gets the HTML document back, not a flight payload. Following a link may do a full page load of a saved file, or it may break if the Next router insists on a flight response. Direct URL loads are the reliable path.
- **Admin and API.** Not exported. With `BOTP_STATIC_EXPORT=on` the footer does not link to `/admin`. There is no Payload login and no REST or GraphQL.
- **Writes.** Log-a-result, proposals, comments, votes, and server actions have nowhere to go.
- **Forecast pages.** From 30 Nov 2026 the static build sets `BOTP_PUBLIC_FORECASTS=on` (Damon's approval). The forecast pages read a baked file, `src/lib/forecasts/public-data.json`, written by `npm run bake:forecasts` from `data/backtests/report*.json` and `data/live/track.json`; a test fails if that file drifts from the repo reports. Pages: `/predictions` (the hub that links to cricket and chess), `/predictions/cricket` and `/predictions/chess` (each sport’s locked forecasts and track record), `/predictions/model-card`, `/methodology/backtests` (the technical write-up with calibration charts), `/methodology/calibration` (reliability, rolling Brier and population stability, kept noindex), `/methodology/forecasting`, and `/try-it-live`, whose button reads `/forecast-data/upcoming.json`, the forecast service's `/forecasts/upcoming` answer baked from `services/forecast/snapshot/public.json` (the locked cricket track, the same probabilities as `/predictions`). The button calls a hosted API only when `BOTP_FORECAST_API` is exactly `on` and `NEXT_PUBLIC_FORECAST_API` is an https origin. Both stay unset. Each forecast page carries "For demonstration only, not betting advice. 18+ if you gamble." and a BeGambleAware link; the launch smoke fails the build if either is missing or if betting words appear. Compare's forecast block still needs the server, so the static copy leaves it out. The Payload forecast API stays closed: the server preview (`docker-compose.preview.yml`) keeps `BOTP_PUBLIC_FORECASTS=off`.
- **Every linked page, or the build fails.** The crawler used to stop at 480 routes, so on 30 Nov 2026 the live copy had 2,229 links (quizzes, games, form-vs-official, a draft method note and about 1,800 player pages) that opened the 404 page. It now saves feature pages first (quizzes, games, form-vs-official, methodology, scorecard, architecture, compare), then ranking continuation pages, then hub pages, then every player page, then each player's form page and compare JSON. `EXPORT_PAGE_CAP` in `src/lib/launch/crawl.ts` is 9,000, inside Cloudflare Pages' free limit of 20,000 files. After the crawl, every internal `href`, `src`, sitemap `<loc>` and command-palette link in the saved HTML is checked against the files on disk. Any link without a file, a cap that was reached with pages still waiting, more than 20,000 files, or a file over 25 MiB fails `npm run export:public`.
- **Cricket page weight.** `/cricket` is the first 40 places. Later places are `/cricket/places/2`, `/cricket/places/3`, and so on. A long provisional or inactive list moves to `/cricket/lists/provisional` or `/cricket/lists/inactive`.
- **Canonical URLs.** They are whatever `SITE_URL` was at render time. This trial used `http://127.0.0.1:4317`. Set `SITE_URL` to the public origin before the build you actually upload.
- **Refresh.** There is no revalidation. Change the database, restart the server (or let it read the new rows), run `npm run export:public` again, and upload the new folder.

## How to build it

Postgres must already be migrated, and the v1 environment must be set (`BOTP_READONLY=on`, `BOTP_ENABLED_SPORTS=chess,cricket`, the other `BOTP_*` flags off). Leave `SITE_NOINDEX` unset so only `INDEXABLE_PATHS` is indexable (the code default is `/`, `/methodology` and `/about`, unless you set the list). `SITE_NOINDEX=all` forces every page noindex again. See [deploy.md](deploy.md) and [adr/0007-noindex-until-launch.md](adr/0007-noindex-until-launch.md).

```bash
npm ci
npm run build
BOTP_STATIC_EXPORT=on npm start   # listens on PORT, or 4317; hides the footer Admin link
npm run export:public             # reads EXPORT_BASE_URL, default http://127.0.0.1:4317
npm run serve:static -- static-export 4321
npm run smoke:launch -- --base-url http://127.0.0.1:4321 --mode static --static-dir static-export
```

`BOTP_STATIC_EXPORT=on` is only for the process that renders the snapshot. Leave it unset on the ordinary Node server, where a kill-switch preview (`SITE_NOINDEX=true`) still shows the Admin link. An explicit public build (`SITE_NOINDEX=false`) hides that link as well. The snapshot unsets `SITE_NOINDEX`, so the default allowlist is indexable and the Admin link stays hidden because of `BOTP_STATIC_EXPORT`.

`static-export/` is gitignored. Do not commit it.

Set `SITE_URL` to the origin you will publish (no trailing slash) before `npm run build`, so canonicals and Open Graph URLs match that host. Operator name and email are read at render time. Placeholders are omitted and the contact line says where they will appear. Real values are baked into the HTML.

## Cloudflare Pages, later

Documentation only. No project was created.

1. Do not set the Pages build command to `npm run build` or `next build`. There is no database on the Pages builder, and `output: 'export'` fails.
2. Produce `static-export/` on a machine that has the database, using the commands above, with `SITE_URL` set to the public origin.
3. Create a Pages project whose output is that folder. Direct upload works. A CI job can also upload the folder as the artifact. The Pages build command should be empty, or it should only publish the folder a previous step already built.
4. Pages reads `_headers`. `X-Robots-Tag: noindex, nofollow` is set for every path except the allowlist (`/`, `/methodology` and `/about` by default). Pages uses `404.html` for unknown paths, which is how `/snooker`, `/admin`, and `/api` stay 404.
5. Add the custom domain only after Damon has agreed the host. This file does not do that.
6. To refresh rankings, repeat step 2 and upload again. There is no runtime database.

A free static host is a reasonable place for this read-only snapshot. It is not a substitute for the Node server if the admin, the API, or live search have to keep working. The Cloudflare Pages steps for this v1 choice are in [cloudflare-pages.md](cloudflare-pages.md).
