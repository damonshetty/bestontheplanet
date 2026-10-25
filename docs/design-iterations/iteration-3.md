# Iteration 3 — the record, not the chrome

Reviewed the iteration 2 sheet at desktop 1440 and mobile 390, including a crop of the ranking rows and the bottom of the home screen.

## Critique

The board finally behaves like a board. Chips hold “Up 1”, “Down 1”, and “New” after the animation ends. Sparklines sit in the form column, including on a phone. Snooker, darts, cricket, Formula 1, and chess can be told apart with the type turned off. That is no longer a whosgoated tile grid.

What is left is the chrome around the answer, and the two pages that are still templates.

On a 390px screen the private-preview banner, a two-row header, the question, the dek, and the demonstration warning consume the top half. Snooker, the lead row, arrives at the bottom edge. The sticky header is frosted glass. `backdrop-filter` is the expensive part of that look, and on a page that already has a solid near-black field it adds nothing you can see.

“Some inputs” is still written as “Partial inputs” on every darts row. That is a method footnote in the player’s identity line. The title tooltip explains it. The visible words do not.

The profile is a document, not a record. A large initials plate, four statistics, a chart the height of a sparkline, a components table, then results as paragraphs. The chart is the thing a profile is for, and it is the quietest object on the page. Compare is two copies of that card. There is no versus, and a shared event is a sentence (“Demo Player A won. Demo Player B lost.”) rather than a line you can read across.

Focus rings and written movement are in good shape, and the chip fills pass AA (about 12:1, 10:1, and 10:1). The gap is the sticky header covering in-page jumps, and portraits that push the player’s rank below the fold on a phone. Motion does not need another effect. Another fade would be decoration. The draw on the chart and the row wash are enough.

## Planned changes

- Drop the header blur. The bar is solid near-black. `scroll-padding-top` keeps anchored events from sitting underneath it.
- Tighten the mobile mast so the lead sport is on the first screen, and shorten the profile plate on small screens.
- Say “Some inputs left out” instead of “Partial inputs”. The explanation stays on the control.
- Draw a quiet brass fill under the rating line so the history has weight. The line still draws itself. The fill does not move layout.
- Set verified results as a tape: Won, Lost, or Drew in the same fills as the week chips, then the event, the opponent, and the source.
- Put “vs” between the two compare cards. Shared events read as left result, event, right result.

No new animation, no new font, no third-party asset.
