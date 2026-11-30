# Ask search engines not to index the site until launch

Status: In this repository. Left as it is.

`SITE_NOINDEX` is on unless it is set to exactly `false`. While it is on, every page gets a robots meta of `noindex, nofollow`, the server sends `X-Robots-Tag: noindex, nofollow`, and `/robots.txt` is `Disallow: /` with no sitemap line. The sitemap file still lists the public pages, so it is never empty, but nothing points crawlers at it. The static export repeats the header rule in `_headers`.

The preview banner says the site is private. Launch, including lifting noindex, is a separate decision. This architecture page does not change that.
