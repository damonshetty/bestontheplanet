# Rate limits, a kill switch, and no indexing of the APIs

Status: Draft pull request #33, not merged. Not deployed.

The public forecast API and the MCP server in that pull request are read-mostly and unauthenticated on the read tools. The guards around them are:

- CORS is an allow-list. A lookalike origin is refused. The defaults include the site and local development origins.
- Each IP and the whole process have a sliding window. A 429 includes the real wait, in `Retry-After` and in the body.
- A kill switch returns 503 for the data routes and leaves health up, so a bad demo can be stopped without a redeploy.
- Writes, locks, odds, and evaluation stay closed. In public snapshot mode they stay closed even with a bearer token.
- `X-Forwarded-For` is trusted only from a private or loopback peer, and only the first address is used. A visitor cannot pick their own rate-limit key.

Both services send `noindex, nofollow` on every response and serve `/robots.txt` with `Disallow: /`.
