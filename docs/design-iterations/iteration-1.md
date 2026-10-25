# Iteration 1 — the form sheet

Reviewed at desktop 1440×1200 and mobile 390×844, home and the darts ranking, on the milestone 2 build.

## Critique

The page introduces itself as a magazine and only later as a ranking. On desktop the Fraunces headline, italic brass “right now”, tracked kicker, and square bullet occupy the top of the viewport. The five number ones sit underneath in equal dark tiles. On a 390px screen the same headline, the wrapped navigation, and a full-width Search control push Snooker past the first screen. A visitor who came to see who is best has to scroll past a slogan.

The tiles are the 2024–2026 ranking template. Near-black field, one gold accent, an optical serif, uppercase micro-labels, a brass “01” plate, monogram portraits with crop-mark corners, and a 4px hover lift. Sites in the whosgoated mould use that same recipe: dark board, gold, big index numbers, player rows. Nothing here would tell a stranger this is bestontheplanet rather than a Framer kit called Editorial Rankings. Snooker spanning two rows is the only attempt at hierarchy, and it fails because every tile uses the same type sizes. The sport “textures” are wallpaper. Darts, Formula 1, and snooker all read as dark rectangles. Baize, oche, and grid are not identifiable at arm’s length.

The sport page repeats the problem under the hero. “Best darts player right now” is set like a poster, then a summary, two timestamps, a method link, a demonstration warning, and a movement sentence all arrive before the person who is number one. The hero then spends its loudest type on “01”, not on Demo Arrow A. Below that, the list is an admin table. “Partial inputs” sits on the same line as the country, in the same size, so a methodology footnote outranks the player’s identity. There is no column header, so Score and “Up 1” compete.

The brass “01” wordmark, the dashed People’s rank box, and “Photograph to follow” all admit the design is still a placeholder. The fictional pill is absolutely positioned into the epithet. Movement green on a green-black tile is doing almost no work, and on a true baize green it would fail contrast.

Search is a bordered button that wraps onto its own row. It looks like a filter. The palette is unchanged this round; it still behaves like a generic command dialog. Motion is a generic card lift. Rank rows only travel when a place changed, so snooker feels static and the movement has no durable column.

Accessibility is ahead of the visuals: focus rings exist, movement is written in words, and the measured pairs on the old near-black pass AA. That does not excuse a focus ring in brass, which drops under 4.5:1 on a real baize green. `backdrop-filter` on the sticky header is a mobile cost left for a later pass.

## Planned changes

- Replace the bento with a form sheet. One row per sport, shared columns (sport, number one, score, week). The first row is taller. The name is the largest type. Sport index numbers 01–05 go away so they cannot be confused with a player’s rank.
- Give each sport a field you can name with the screen dimmed: snooker is baize green, darts keeps a segment strip, cricket has a crease, Formula 1 has start lights, chess has a checked gutter. Text on those fields is cream, including movement, because brass and “up” green fail or muddy on baize.
- Shrink the home question to a headline, not a poster. On the sport page, put the number one immediately under the question and the explanation after the hero.
- Drop the crop marks and the “01” plate. Wordmark is the name plus a brass live mark. Plates say “Fictional plate”, not “Photograph to follow”.
- Add a column header to the ranking. Move “Partial inputs” onto its own quiet line with an explanation in the title.
- Align every sheet row to the same grid, with a shared right gutter so decorations never cover the score.
- Focus on sport fields uses cream, which passes AA on every sport deep. People’s rank loses the hazard-stripe placeholder border.

Search behaviour, filter controls, and the rank-row travel animation stay for the next pass.
