# Local preview with Docker Desktop

This runs the v1 site on your own PC. It does not deploy, change DNS, or use a paid host. The database password in the compose file is the same local default already in `.env.example`. It is not a production credential. `PAYLOAD_SECRET` is not in git: the container generates one on first start, or uses `PREVIEW_PAYLOAD_SECRET` if you set it.

The site listens on [http://127.0.0.1:4317](http://127.0.0.1:4317) only. Postgres stays inside the compose network.

First start migrates, seeds, clears the demonstration, imports the licensed chess and cricket results, and recomputes both boards. That download is a few minutes. Later starts only boot the server.

Flags match the v1 preview: `SITE_NOINDEX=true` (the kill switch, so this preview stays fully noindex), `BOTP_READONLY=on`, `BOTP_ENABLED_SPORTS=chess,cricket`, forecasts, public results, the widget, and reviewer credit off. Operator name and email are the placeholders `PLACEHOLDER` and `placeholder@example.com`. The Cloudflare Pages snapshot does not set `SITE_NOINDEX`, so the published allowlist is indexable: `/`, `/methodology` (and everything under it) and `/about`. Every other page stays noindex.

## Windows (PowerShell)

From the repository directory, with Docker Desktop running:

```powershell
docker compose -f docker-compose.preview.yml up -d --build
```

Watch the first boot until the log says the site is ready:

```powershell
docker compose -f docker-compose.preview.yml logs -f app
```

Stop the containers and keep the database:

```powershell
docker compose -f docker-compose.preview.yml stop
```

Start again without rebuilding:

```powershell
docker compose -f docker-compose.preview.yml start
```

Wipe the database, the generated secret, and the containers:

```powershell
docker compose -f docker-compose.preview.yml down -v
```

If the first boot stops halfway, wipe and run `up` again. A half-finished import is not resumed.

## Optional overrides

Copy `.env.preview.example` to `.env.preview` only if you want your own secret or operator values. Compose reads the shell and a `.env` file for substitution, not `.env.preview`, unless you point at it:

```powershell
docker compose --env-file .env.preview -f docker-compose.preview.yml up -d --build
```

Leave `PREVIEW_PAYLOAD_SECRET` empty to generate one. Do not commit `.env.preview`.

## Export a folder for Cloudflare Pages

The preview keeps serving `http://127.0.0.1:4317`. This command writes a separate folder, `static-export`, on your PC, with canonicals rewritten to the public site and the Admin link removed. Wait until the first boot has finished.

```powershell
docker compose -f docker-compose.preview.yml exec -e SITE_URL=https://bestontheplanet.org app npm run export:public
```

The folder is the one you drag into Cloudflare Pages. Details are in [cloudflare-pages.md](cloudflare-pages.md).

## What you should see

Home, `/chess`, and `/cricket` load. `/snooker`, `/darts`, and `/formula-1` are 404. Pages ask search engines not to index the site. The contact line says a public email will appear later. The footer Admin link is still there on this noindex preview; it is hidden on an indexable build and in the static export.
