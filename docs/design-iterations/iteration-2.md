# Iteration 2 — the week column and the finder

Reviewed the iteration 1 form sheet at desktop 1440 and mobile 390, home and darts.

## Critique

The sheet is a real object now. Snooker is baize, and the other rows are no longer the same dark card. That is the first time the page does not look like a whosgoated-style tile grid. It is not finished. Darts, Formula 1, and chess are still near-black bars with a gadget in a gutter: a segment strip, two dots, a checker. At arm’s length three of the five rows are the same dark bar with the same condensed name, the same 100.00, and the same “No change”. The sport identity is a 40px decoration, not the row.

The week column is the weakest part of an otherwise columnar layout. “No change”, “New”, and “Up 1” are set as body text. Nothing in the column has a shape, so the eye does not group it. On the darts list the moved rows travel once and then sit there looking like every other row. The animation has no resting state. There is no wash, no chip, no reserved mark. If you blink you miss the only motion that means something.

Form is missing on a phone. The sparkline is `display: none` under 760px, so the column that was added on desktop does not exist where space is tightest. The row is name, score, and a sentence.

Search is still a generic command palette. The button says Search, the panel is a centred card with a brass border and a heavy shadow, and a hit does not say why it matched. “Doubel Top” finding Demo Arrow A is the product, and the result looks the same as a name match. The footer instructions are a keyboard cheatsheet in one unwrapping line. Filters under the ranking are a browser fieldset: three native selects in a box, no way to clear them, and the legend “Filter this ranking” looks like an admin form parked under a broadcast hero.

Hover is still a 2px lift plus a brightness filter. That is the template motion the last pass was supposed to leave behind. `backdrop-filter` on the sticky header is still paying a mobile cost. Contrast on the baize is in better shape than before; the new risk is putting “up” green text back on top of baize if the week mark is not given its own fill.

## Planned changes

- Give movement a chip with its own fill: light green, salmon, or brass, dark text on each, so the week column reads when the row is baize or black. Words stay (“Up 1”, “New”, “No change”). The chip is the resting state. Rows that actually changed also run a one-shot brass wash that does not change height.
- Stop lifting cards. A 4px brass rule draws on the left edge of a sheet row instead.
- Show the sparkline on small screens in its own grid row.
- Anchor the finder to the top of the viewport, full content width, no floating shadow. Each hit carries a sport-coloured tick and says when the match was a nickname, a country, or the sport. The button reads “Find”.
- Add `matchedOn` to the search ranker and cover nickname and country in the tests.
- Filters lose the boxed fieldset and gain a Clear control when one is set.

Header blur, the profile, and the compare layout stay for the next pass.
