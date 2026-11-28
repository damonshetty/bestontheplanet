# The public site is a static snapshot

Status: In this repository.

The public pages are rendered by the Node server, then saved with `npm run export:public` and served as files. Cloudflare Pages is the host that workflow is written for. The workflow is manual (`workflow_dispatch`) and this change does not run it.

`output: 'export'` in Next.js does not finish here. The root layout is dynamic, `/robots.txt` is a dynamic route, and Payload's admin and API need a server. The crawler keeps the HTML the production server already renders, writes `_headers` with `X-Robots-Tag: noindex, nofollow`, and writes `404.html`. Search, admin, and anything that posts back to the server are not in the snapshot.

Rankings change only when someone rebuilds and exports again. That is the trade for a free static host and no database on the public edge.
