# Forecasts are probabilities, not tips

Status: Merged to main in pull request #33 on 29 Nov 2026. Not deployed. The public forecast page on this site stays off unless `BOTP_PUBLIC_FORECASTS` is exactly `on`.

Upcoming forecasts from the forecast service may be shown as model probabilities only. Bookmaker prices, value language, betting links, affiliates, and tips stay off the public response. Each public forecast carries this sentence, with a link to [BeGambleAware](https://www.begambleaware.org/):

For demonstration only, not betting advice. 18+ if you gamble.

A bet-shaped question is answered with those probabilities and the same sentence. It is not answered with a selection or a price. Locks, results, admin, evaluation, and price routes stay closed in the public snapshot even if a bearer token is sent.

The method note at `/methodology/forecasting` on this site already says the public predictions page is switched off. This decision does not turn it on.
