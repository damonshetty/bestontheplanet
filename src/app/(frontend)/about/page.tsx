import { pageMetadata } from '@/lib/seo'

export const metadata = pageMetadata({
  title: 'About this ranking',
  description: 'Who operates Best on the Planet, and what the site will not claim.',
  path: '/about',
})

export default function AboutPage() {
  return (
    <article className="prose">
      <p className="kicker">About</p>
      <h1 className="page-title">About this ranking</h1>
      <p>
        Best on the Planet is a personal project operated by Damon S in the United Kingdom. It answers one question per
        field: who is best right now, on verified results, with the method written down.
      </p>
      <p>
        The site is unofficial. It is not affiliated with or endorsed by any governing body, tour, league, club, prize
        committee or person featured. It does not use official logos.
      </p>
      <h2>What is live in this version</h2>
      <p>
        Categories, people, events and results can be added in the admin. A result needs a source link and stays pending
        until a second source is recorded. The scoring code recomputes a snapshot from a named methodology version.
        The public pages show that algorithm rank. The People&apos;s rank is a labelled empty panel.
      </p>
      <h2>What the pages will not say</h2>
      <p>
        The site does not guess why someone is absent, and it does not publish health information. Status is active,
        inactive or retired. Rankings use measured wording: a place is a place in a named method, not a comment on
        character.
      </p>
      <h2>Quizzes and games</h2>
      <p>
        Quizzes and the daily puzzles are open to anyone. They do not ask for an account. A streak, a weekly call and the sound
        switch are stored on your device only. There is no leaderboard. A weekly call is compared with the locked forecast and
        with the result once that result is in. Nothing is won or lost.
      </p>
      <h2>Corrections</h2>
      <p>
        A postal address, a privacy contact and an ICO registration number are still to be supplied by Damon before
        a public launch. Until then the site stays noindex. There is no analytics and no advertising.
      </p>
      <h2>Demonstration data</h2>
      <p>
        The seeded names, including Demo Player A, are fictional. They exist so the ranking can be seen working. Remove
        them with <code>npm run clear-demo</code>. Do not treat a demonstration score as a fact about a real person.
      </p>
    </article>
  )
}
