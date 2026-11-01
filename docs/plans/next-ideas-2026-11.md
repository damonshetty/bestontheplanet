# Next ideas, 1 Nov 2026

Ranked inside each group. This is a study list. It does not promote a model and it does not change the live site.

The numbers it relies on are in [the 1 Nov backtest](../backtests/method-0.3.1-2026-11.md).

## Algorithm

1. **Fit the Test draw by era on the long file, then score it held out by year.** Stored Test draws are 15/41 in 2009 and 2/50 in 2024. On 2023–2026 the gap, era and venue terms all fit to zero and the draw probability stays at 0.05, so held-out log loss gets worse (0.6735 against 0.6574 for 0.2.0). On 2001–2026 the gap slope turns on (0.8) but a single curve still predicts about 0.23 draws against 0.19 observed, and log loss stays near 0.70. The era/venue study was not run on that file. That is the next fit, not another constant ν.

2. **Leave 0.3.1 and the wider chess grid unpromoted.** Separate home offsets do differ (short-sample Test +40, ODI +80, T20 +60 against one shared +60) and they do not win on log loss. Chess White moved from the old ceiling of 80 to 120, which is inside the new grid, and held-out log loss went from 0.9253 to 0.9273. The full-sample slope moved to 3, also inside the grid. A penalty toward a smaller White offset is the next chess lever, not a still wider grid.

3. **Do not search the K / half-life / recent-weight grid again until a structural fit wins on the frozen prefix.** October’s K-grid gains were 0.0033 (cricket 0.3.0) and 0.0012 (chess). Both are smaller than the gaps above.

## Data

1. **Keep the 2001–2026 Cricsheet file and treat each year with n under about 50 as too small to read.** 0.2.0 log loss from 2018 through 2026, all with n above 200 except 2020 (n = 131), sits between 0.6398 and 0.6838. 2002 is 5 matches.

2. **Retry the five Lichess rounds that returned HTTP 429, then score 0.2.0 and 0.3.0 year by year on the merged 6,863-game file.** The search from 2015-01-01 kept nothing before 2017-12-01. Fifteen October games were copied in because those rounds failed. The walk-forward on that file was not in the 1 Nov numbers when this list was written.

3. **Leave Afghanistan’s withheld matches as a known hole.** Cricsheet still does not ship them. Do not fill them from another site.

## UX

1. **Keep 0.3.0 and 0.3.1 off the public forecast page except as a named study.** The page should not list these scores or any real player or team.

2. **If a Test draw is ever shown, show the draw probability on its own, not only the favourite.** The 7 recent draws were given about 0.05. A favourite-only accuracy hides that.

3. **Leave the fictional demonstration in place until a model beats 0.2.0 on held-out log loss.** That has not happened for cricket. Chess 0.3.0 still beats 0.2.0 by a wide margin on the October file, and the wider grid did not add to it. Promotion remains a separate decision.

## Launch checklist

The about page says there is no analytics yet, and the site stays `noindex` until launch. None of the items below are done.

1. **Exclude test-bot and preview traffic from analytics** before any analytics snippet is added. There is no analytics code in the site today, so the filter has to be part of the first snippet, not a later patch.

2. **Add a per-IP hit throttle.** The app has no rate limit on public pages or the search endpoint.

3. **Take a database backup and record its hash before a deploy.** No backup script is in the repo. Do not deploy onto a database that has not just been copied and hashed.

4. **Push the commit that will be deployed, and deploy that commit.** Do not deploy from a dirty tree or from a branch that has not been pushed.

5. **Keep the rendered title under 60 characters.** `pageMetadata` already cuts the page title at 58 characters. Check the final `<title>`, including any suffix, on the home page, a sport page and a player page. The Payload admin suffix is `· Best on the Planet`, which is a separate string and can push an admin title over 60.

6. **Sync the sitemap with the routes that should be indexed.** While `noindex` is on, the sitemap is empty. The people query stops at 500. `/search` and `/compare` are not listed. Fix the cap and the route list before indexing is turned on.
