const NAMES: Record<string, string> = {
  chess: 'Chess',
  cricket: 'Cricket',
  snooker: 'Snooker',
  darts: 'Darts',
  'formula-1': 'Formula 1',
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
}

/**
 * The static host's 404 page. Self-contained, so it reads the same at any
 * depth and needs no script. Links go home and to each public board.
 */
export function notFoundHtml({ sports }: { sports: readonly string[] }): string {
  const boards = sports
    .filter((slug) => NAMES[slug])
    .map((slug) => `<li><a href="/${escapeHtml(slug)}">${escapeHtml(NAMES[slug])} ranking</a></li>`)
    .join('\n          ')
  return `<!doctype html>
<html lang="en-GB">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex, nofollow">
    <title>Page not found · Best on the Planet</title>
    <link rel="icon" href="/icon.svg" type="image/svg+xml">
    <style>
      :root { color-scheme: dark; }
      body { margin: 0; background: #100e0c; color: #f6f1e8; font: 18px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif; }
      main { max-width: 40rem; margin: 0 auto; padding: 3rem 1.25rem; }
      .kicker { color: #f0c14d; letter-spacing: .08em; text-transform: uppercase; font-size: .8rem; margin: 0 0 .5rem; }
      h1 { font-size: 2rem; line-height: 1.15; margin: 0 0 1rem; }
      a { color: #f0c14d; }
      ul { padding-left: 1.2rem; }
      li { margin: .35rem 0; }
    </style>
  </head>
  <body>
    <main>
      <p class="kicker">Best on the Planet</p>
      <h1>Page not found</h1>
      <p>There is no page at this address. It may have been mistyped, or it belongs to a part of the site that is switched off.</p>
      <nav aria-label="Where to go next">
        <ul>
          <li><a href="/">Home: who is best right now</a></li>
          ${boards}
          <li><a href="/methodology">How the score works</a></li>
        </ul>
      </nav>
    </main>
  </body>
</html>
`
}
