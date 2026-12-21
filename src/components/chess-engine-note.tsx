/** Plain-English note for how the live chess forecast ratings are built. */
export function ChessEngineNote() {
  return (
    <aside className="forecast-engine-note" aria-labelledby="chess-engine-note-heading">
      <h2 id="chess-engine-note-heading">How the chess ratings work</h2>
      <ul>
        <li>
          Players earn ratings purely from our classical Lichess game history. FIDE Elo is kept only as a separate
          benchmark.
        </li>
        <li>
          The engine uses an Elo-style core with recency decay (6-month half-life, K=24), so recent form weighs more
          heavily. It then converts the rating gap into explicit White win, draw, and Black win probabilities, using a
          Davidson draw curve and a White first-move adjustment.
        </li>
      </ul>
    </aside>
  )
}
