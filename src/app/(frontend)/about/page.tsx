import Link from 'next/link'

import { aboutAnalyticsSentence, measurementId } from '@/lib/analytics/ga'
import { operatorEmail, operatorName } from '@/lib/operator'
import { pageMetadata } from '@/lib/seo'
import { forecastsPublic } from '@/lib/settings'

export const metadata = pageMetadata({
  title: 'About this ranking',
  description: 'Who operates Best on the Planet, and what the site will not claim.',
  path: '/about',
})

export default function AboutPage() {
  const name = operatorName()
  const email = operatorEmail()
  const analyticsLine = aboutAnalyticsSentence(measurementId() !== null)
  return (
    <article className="prose">
      <p className="kicker">About</p>
      <h1 className="page-title">About this ranking</h1>
      <p>
        Best on the Planet is a personal, non-commercial project
        {name ? <> operated by {name}</> : null} in the United Kingdom. It answers one question per
        sport: who is best right now, on verified results, with the method written down.
      </p>
      <p>
        The site is unofficial. It is not affiliated with or endorsed by any governing body, tour, league,
        club, prize committee or person featured. It does not use official logos.
      </p>
      <h2>What is live in this version</h2>
      <p>
        The public rankings cover chess and cricket only. Snooker, darts and Formula 1 stay in the codebase
        but are not shown. Chess results come from Lichess broadcast games, published under CC0. Cricket
        batting figures come from Cricsheet, used under the Open Data Commons Attribution Licence (ODC-By).
        Each listed result has a source link. The second URL on a licensed open-data row points at the same
        collection, not at an independent check.
      </p>
      <p>
        The public pages show the algorithm rank from a named method.{' '}
        {forecastsPublic() ? (
          <>
            Match forecasts are published as model probabilities only, for demonstration and not as betting advice:
            see <Link href="/predictions">forecasts and track record</Link>,{' '}
            <Link href="/methodology/forecasting">how forecasts are made</Link> and the{' '}
            <Link href="/methodology/backtests">technical backtest write-up</Link>.
          </>
        ) : (
          <>
            Forecasts stay private. The method is on <Link href="/methodology/forecasting">how forecasts are made</Link>.
          </>
        )}{' '}
        The site is read-only: public forms for logging a result or proposing a category are switched off.
      </p>
      <h2>What the pages will not say</h2>
      <p>
        The site does not guess why someone is absent, and it does not publish health information. Status is
        active, inactive or retired. Rankings use measured wording: a place is a place in a named method, not
        a comment on character.
      </p>
      <h2>Quizzes and games</h2>
      <p>
        Quizzes and the daily puzzles are open to anyone. They do not ask for an account. A streak, a weekly
        call and the sound switch are stored on your device only. There is no leaderboard. Nothing is won or
        lost.
      </p>
      <h2>Corrections</h2>
      {email ? (
        <p>
          If something looks wrong, email <a href={`mailto:${email}`}>{email}</a>
          {name ? <> and address it to {name}</> : null}. {analyticsLine}
        </p>
      ) : (
        <p>
          A public contact email will appear here before the site is opened to search engines. Until then
          this preview stays hidden from Google. {analyticsLine}
        </p>
      )}
      <p>
        The scoring method is explained on the <Link href="/methodology">methodology</Link> page. How the
        site handles information is on the <Link href="/privacy">privacy notice</Link>. The{' '}
        <Link href="/terms">terms of use</Link> set out what the rankings are, and are not.
      </p>
    </article>
  )
}
