# Cricsheet men's international JSON, trimmed extract

Source packs, from https://cricsheet.org/downloads/ :

- `tests_male_json.zip`
- `odis_male_json.zip`
- `t20s_male_json.zip`

Licence: Open Data Commons Attribution License (ODC-By). Cricsheet requires attribution. See https://cricsheet.org/ and https://opendatacommons.org/licenses/by/1.0/.

This is not the full historical database. Each zip keeps match files whose first `info.dates` value is on or after 1 November 2025. The extract was taken on 27 November 2026 from packs whose `tests_male_json.zip` Last-Modified header was 25 November 2026. Matches published after that date are not in these files.

The importer downloads the live packs first. It uses this extract only when that download is missing, truncated, or not a zip. The three full packs are about 48MB together, which is more than the size we will commit, so only this extract is in git.

Attribution: Cricsheet (https://cricsheet.org/).

`SHA256SUMS` is the sha256 of the three zip files in this directory.

Chess in the same import is separate. Those games are Lichess broadcasts under CC0, already stored at `data/backtests/chess.json`. That file is not fetched from the network.
