import { Fragment } from 'react'

import { ScoreMetricHeading } from '@/components/score-metric-heading'
import { formatUkDate } from '@/lib/format'
import type { ChallengerPublic, ChallengerStudyPublic, MetricTriple, ModelScorePublic } from '@/lib/challengers/types'
import type { ForecastSport } from '@/lib/forecasts/results-table'

function fixed4(value: number | null | undefined): string {
  return value == null || !Number.isFinite(value) ? '—' : value.toFixed(4)
}

function percent(value: number | null): string {
  return value == null || !Number.isFinite(value) ? '—' : `${(value * 100).toFixed(1)}%`
}

function count(value: number): string {
  return value.toLocaleString('en-GB')
}

function gainText(model: ModelScorePublic): string {
  if (model.role === 'champion') return '0.0000'
  return fixed4(model.logLossGainVsChampion)
}

function sideText(sides: { id: string; champion: number; logistic: number }[], key: 'champion' | 'logistic'): string {
  return sides.map((side) => `${side.id} ${(side[key] * 100).toFixed(1)}%`).join(', ')
}

function formatLabel(format: string | null): string {
  if (format === 'test') return 'Test'
  if (format === 'odi') return 'ODI'
  if (format === 't20') return 'T20I'
  if (format === 'classical') return 'Classical'
  return '—'
}

function MetricCells({ metrics }: { metrics: MetricTriple }) {
  return (
    <>
      <td className="num">{count(metrics.n)}</td>
      <td className="num">{fixed4(metrics.logLoss)}</td>
      <td className="num">{fixed4(metrics.brier)}</td>
      <td className="num">{percent(metrics.accuracy)}</td>
    </>
  )
}

const FORMAT_ORDER = ['test', 'odi', 't20', 'classical']

function orderedFormats(study: ChallengerStudyPublic) {
  return [...(study.models[0]?.byFormat ?? [])].sort(
    (left, right) => FORMAT_ORDER.indexOf(left.format) - FORMAT_ORDER.indexOf(right.format),
  )
}

function comparisonModels(study: ChallengerStudyPublic): ModelScorePublic[] {
  if (study.sport !== 'chess') return study.models
  return study.models.filter((model) => model.role !== 'baseline')
}

function ChessComparisonTable({ study }: { study: ChallengerStudyPublic }) {
  const models = comparisonModels(study)
  return (
    <div className="scroll-x">
      <table className="stat-table chess-challenger-table">
        <caption>
          Chess held-out scores, {formatUkDate(study.testFrom)} to {formatUkDate(study.testTo)}, n={count(study.testN)}.
          Each column is one model on the same games. Champion {study.championVersion}. Lower log loss and lower Brier
          are better. Skill vs baseline is 1 − model log loss / draw-rate log loss. A three-way coin has Brier 0.6667.
        </caption>
        <thead>
          <tr>
            <th scope="col">Metric</th>
            {models.map((model) => (
              <th key={model.id} scope="col" className="num">
                {model.role === 'champion' ? <strong>{model.label}</strong> : model.label}
                {model.role === 'champion' ? <span className="stat-note">Current champion</span> : null}
                {model.description ? <span className="stat-note">{model.description}</span> : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">n</th>
            {models.map((model) => (
              <td key={model.id} className="num">
                {count(model.overall.n)}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">Accuracy</th>
            {models.map((model) => (
              <td key={model.id} className="num">
                {percent(model.overall.accuracy)}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">
              <ScoreMetricHeading metric="brier" label="Mean Brier score" />
            </th>
            {models.map((model) => (
              <td key={model.id} className="num">
                {fixed4(model.overall.brier)}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">
              <ScoreMetricHeading metric="logLoss" label="Mean log loss" />
            </th>
            {models.map((model) => (
              <td key={model.id} className="num">
                {fixed4(model.overall.logLoss)}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">Skill vs baseline</th>
            {models.map((model) => (
              <td key={model.id} className="num">
                {fixed4(model.skillVsBaseline)}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">Log-loss gain vs champion</th>
            {models.map((model) => (
              <td key={model.id} className="num">
                {gainText(model)}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  )
}

function StudyBlock({ study }: { study: ChallengerStudyPublic }) {
  const logistic = study.models.find((model) => model.id === 'logistic-multinomial' || model.id === 'logistic-rating-gap')
  const formats = orderedFormats(study)
  const extraChallengers = study.models.filter((model) => model.role === 'challenger' && model.id !== logistic?.id)
  return (
    <div>
      <h3>{study.sport === 'cricket' ? 'Cricket' : 'Chess'}</h3>
      <div className="prose">
        <p>
          Training is {formatUkDate(study.trainFrom)} to {formatUkDate(study.trainTo)} ({count(study.trainN)}{' '}
          {study.sport === 'cricket' ? 'decisive matches' : 'games'}). The cut-off is {formatUkDate(study.cutoff)}. The
          held-out matches are {formatUkDate(study.testFrom)} to {formatUkDate(study.testTo)} ({count(study.testN)}). The
          same matches are scored for every model in this block. {study.outcomes}
        </p>
        <p>{study.features}</p>
        <p>{study.homeNote}</p>
        {study.sport === 'chess' ? (
          <p>
            The extra chess challengers use the same held-out games. Gradient-boosted trees, the ordered logit, the small
            neural net and the random forest are fit on games on or before the cut-off. Glicko-2 ratings walk forward and
            use only earlier dates. Same-day results stay out.
          </p>
        ) : null}
        <p>
          {logistic?.beatsChampionBy001
            ? `Logistic regression lowers held-out log loss by at least 0.01 (gain ${fixed4(logistic.logLossGainVsChampion)}). That is the champion’s promotion bar. It is reported here and not applied.`
            : `Logistic regression does not lower held-out log loss by 0.01 (gain ${fixed4(logistic?.logLossGainVsChampion ?? null)}). The champion stays ${study.championVersion}.`}
        </p>
        {extraChallengers.length > 0 ? (
          <p>
            {extraChallengers.some((model) => model.beatsChampionBy001)
              ? `${extraChallengers
                  .filter((model) => model.beatsChampionBy001)
                  .map((model) => model.label)
                  .join(', ')} lowers held-out log loss by at least 0.01. That bar is reported here and not applied.`
              : 'No extra chess challenger lowers held-out log loss by 0.01.'}{' '}
            None of these models is promoted from this table. A locked champion probability stays on the model that wrote
            it.
          </p>
        ) : null}
      </div>
      {study.sport === 'chess' ? (
        <ChessComparisonTable study={study} />
      ) : (
        <div className="scroll-x">
          <table className="stat-table">
            <caption>
              Cricket held-out scores, {formatUkDate(study.testFrom)} to {formatUkDate(study.testTo)}, n=
              {count(study.testN)}. Champion {study.championVersion}. Lower log loss and lower Brier are better. Brier is
              the multiclass score: a coin flip is 0.5000.
            </caption>
            <thead>
              <tr>
                <th scope="col">Model</th>
                <th scope="col" className="num">
                  n
                </th>
                <th scope="col" className="num">
                  <ScoreMetricHeading metric="logLoss" label="Log loss" />
                </th>
                <th scope="col" className="num">
                  <ScoreMetricHeading metric="brier" label="Brier" />
                </th>
                <th scope="col" className="num">
                  Accuracy
                </th>
                <th scope="col" className="num">
                  Log-loss gain vs champion
                </th>
              </tr>
            </thead>
            <tbody>
              {study.models.map((model) => (
                <tr key={model.id}>
                  <th scope="row">{model.role === 'challenger' ? <strong>{model.label}</strong> : model.label}</th>
                  <MetricCells metrics={model.overall} />
                  <td className="num">{gainText(model)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="scroll-x">
        <table className="stat-table">
          <caption>
            {study.sport === 'cricket'
              ? `Same cricket held-out matches by format. Test, ODI and T20I. Not a separate sample.`
              : 'Chess is classical only. There is no rapid or blitz split in this file.'}
          </caption>
          <thead>
            <tr>
              <th scope="col" rowSpan={2}>
                Model
              </th>
              {formats.map((format) => (
                <th key={format.format} scope="colgroup" colSpan={4}>
                  {format.label} (n={count(format.metrics.n)})
                </th>
              ))}
            </tr>
            <tr>
              {formats.map((format) => (
                <Fragment key={`${format.format}-heads`}>
                  <th scope="col" className="num">
                    n
                  </th>
                  <th scope="col" className="num">
                    <ScoreMetricHeading metric="logLoss" label="Log loss" />
                  </th>
                  <th scope="col" className="num">
                    <ScoreMetricHeading metric="brier" label="Brier" />
                  </th>
                  <th scope="col" className="num">
                    Accuracy
                  </th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {study.models.map((model) => (
              <tr key={model.id}>
                <th scope="row">{model.label}</th>
                {formats.map((format) => {
                  const slice = model.byFormat.find((candidate) => candidate.format === format.format)
                  return slice ? <MetricCells key={format.format} metrics={slice.metrics} /> : null
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** Champion probabilities beside the logistic challenger. Probabilities only. */
export function ForecastChallengers({ report, sport }: { report: ChallengerPublic; sport?: ForecastSport }) {
  const studies = sport ? report.studies.filter((study) => study.sport === sport) : report.studies
  const matches = sport ? report.matches.filter((match) => match.sport === sport) : report.matches
  return (
    <section className="forecast-section" id="challengers" aria-labelledby="challengers-heading">
      <h2 id="challengers-heading">Champion and challengers</h2>
      <div className="prose">
        <p>
          The live champion is the Elo-style rating. Challengers are fit in this repository, on causal pre-match
          features. They are not hosted models and they do not call a paid service. A locked champion probability is
          copied here and is not replaced.
        </p>
        <p>{report.promotionNote}</p>
      </div>
      {studies.map((study) => (
        <StudyBlock key={study.sport} study={study} />
      ))}
      <h3>Locked matches, side by side</h3>
      <div className="prose">
        <p>
          Each row is one locked forecast. The champion column is the probability written before the start. The logistic
          column uses a fit on matches strictly before that start date, so the match itself is not in the fit. These are
          probabilities only.
        </p>
      </div>
      <div className="scroll-x">
        <table className="stat-table">
          <caption>
            {sport === 'cricket'
              ? 'Locked cricket forecasts with the logistic challenger beside the champion. Probabilities only.'
              : sport === 'chess'
                ? 'Locked chess forecasts with the logistic challenger beside the champion. Probabilities only.'
                : 'Locked forecasts with the logistic challenger beside the champion. Probabilities only.'}
          </caption>
          <thead>
            <tr>
              <th scope="col">Match</th>
              <th scope="col">Format</th>
              <th scope="col">Date</th>
              <th scope="col">Champion</th>
              <th scope="col">Logistic regression</th>
            </tr>
          </thead>
          <tbody>
            {matches.map((match) => (
              <tr key={match.id}>
                <th scope="row">{match.fixture}</th>
                <td>{formatLabel(match.format)}</td>
                <td>{formatUkDate(match.startsAt)}</td>
                <td>{sideText(match.sides, 'champion')}</td>
                <td>{sideText(match.sides, 'logistic')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="meta">
        A coin flip has no single higher probability, so its accuracy in the tables above is zero. That is the scoring
        rule for a tie, not a claim that the coin flip never matches a result.
      </p>
    </section>
  )
}
