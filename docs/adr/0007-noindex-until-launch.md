# Index the site gradually, starting with the homepage, methodology and about

Status: In this repository. The previous rule (every page noindex until `SITE_NOINDEX` is exactly `false`) is now the kill switch.

Search engines may index only the paths on the allowlist. The code default is `/`, `/methodology` and `/about`. `/` is only the homepage. `/methodology` and `/about` are sections, so everything under them is on the allowlist too. Every page outside those paths stays `noindex, nofollow`: the robots meta, and `X-Robots-Tag` from the Node server and from Cloudflare `_headers`.

`INDEXABLE_PATHS` overrides the default. It is a comma-separated list. `/` matches only the homepage. Any other entry is a section: `/cricket` matches `/cricket` and `/cricket/...`, and `/chess` works the same way. A page that sets `indexable: false` stays noindex even inside an opened section. That covers predictions, search, games, quizzes, widgets and the public forms, and it covers a ranking or player page that fails the content gates in `src/lib/indexing.ts`.

`/robots.txt` allows crawling (`Allow: /`) and points at the sitemap. It does not `Disallow` the noindex pages. A crawler has to fetch those URLs to see the meta tag. `/sitemap.xml` lists only the allowlisted URLs that also pass the content gates. With the default list and the published chess and cricket methods, that is the homepage, `/about`, `/methodology`, `/methodology/forecasting`, and the two method pages `/methodology/chess-form-v0-2-0-draft` and `/methodology/cricket-form-v0-2-0-draft`. `/methodology` is a section, so `/methodology/backtests` is also `index, follow` in the meta tag and in `_headers`. It is not a sitemap candidate. `/cricket`, `/chess`, `/predictions`, search, games, quizzes, `/privacy` and `/terms` stay noindex.

`SITE_NOINDEX` is the kill switch. Set it to `all` (or `force`, `force-all`, `true`, `on`, or `1`) and every page is noindex again: meta robots, `X-Robots-Tag` including on `/`, `Disallow: /`, and an empty sitemap. The Cloudflare Pages snapshot leaves `SITE_NOINDEX` unset so the allowlist applies. A local `.env` copied from `.env.example` still sets `true`, which keeps that preview fully hidden.

To open cricket or chess later, set `INDEXABLE_PATHS=/,/methodology,/about,/cricket` or `INDEXABLE_PATHS=/,/methodology,/about,/cricket,/chess`, rebuild the snapshot, and upload it. Then request indexing for the new URLs and resubmit the sitemap. Setting `INDEXABLE_PATHS` replaces the code default, so leave `/`, `/methodology` and `/about` in the list. Set `SITE_NOINDEX=all` and rebuild if the whole site has to go dark again.

The preview banner on an indexable page does not claim that every page asks not to be indexed. Probabilities stay probabilities. The forecast disclaimer and the BeGambleAware link stay. Google Analytics still loads only after Accept.
