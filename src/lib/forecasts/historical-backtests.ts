/**
 * Historical backtest figures for the forecasts page.
 * Three separate studies: a teaching Elo comparison, a cricket 0.2.0-draft
 * home and temperature experiment, and a date-corrected chess 0.3.0-draft
 * held-out. They do not share a sample or a baseline.
 * Brier definitions differ and must stay labelled.
 */

/** Saved accuracy such as 0.6131, shown as 61.3%. One decimal place. */
export function accuracyPercent(decimal: string): string {
  const match = /^(\d+)\.(\d+)$/.exec(decimal)
  if (!match) return '—'
  const whole = Number(match[1])
  const frac = Number((match[2] + '0000').slice(0, 4))
  const milli = Math.round((whole * 10000 + frac) / 10)
  return `${(milli / 10).toFixed(1)}%`
}

export const TEACHING_SPLIT = {
  trainFrom: '27 June 2002',
  trainTo: '29 December 2025',
  trainN: '6,127',
  cutoff: '31 December 2025',
  testFrom: '4 January 2026',
  testTo: '24 November 2026',
  testN: '679',
} as const

/** Held-out teaching scores. One-event Brier: a coin flip is 0.2500. */
export const TEACHING_SCORES = [
  { model: 'Elo rating-only', n: '679', logLoss: '0.6217', brier: '0.2167', picked: '430/679 (63.3%)', best: false },
  {
    model: 'Logistic (rating gap + home flag)',
    n: '679',
    logLoss: '0.6152',
    brier: '0.2136',
    picked: '443/679 (65.2%)',
    best: true,
  },
  {
    model: 'Platt scaling of the Elo logit',
    n: '679',
    logLoss: '0.6222',
    brier: '0.2168',
    picked: '427/679 (62.9%)',
    best: false,
  },
  { model: 'Coin flip', n: '679', logLoss: '0.6931', brier: '0.2500', picked: '—', best: false },
] as const

/**
 * The 65.2% and 0.6152 row is the Python lesson, not the live champion.
 * Live-engine figures are the 0.2.0-draft scores on the same 679 matches.
 */
export const TEACHING_ENGINE_NOTE =
  'The 65.2% and the log loss 0.6152 come from a simplified Elo built in the Python scikit-learn lesson, not from the live engine. On these same 679 held-out matches, the live champion 0.2.0-draft scores 59.2% accuracy and 0.6580 log loss. Logistic regression built in the site code scores 60.1% and 0.6507.'

/** Training-window log loss, rounded as in the lesson note. Not the test table. */
export const TEACHING_TRAIN_LOG_LOSS = { elo: '0.633', logistic: '0.625', n: '6,127' } as const

export const TEACHING_PLATT = { slope: '0.98', intercept: '0.02' } as const

export const EXPERIMENT_SPLIT = {
  trainFrom: '1 October 2023',
  trainTo: '25 January 2026',
  trainN: '1,576',
  testFrom: '26 January 2026',
  testTo: '14 October 2026',
  testN: '602',
  adoptionBar: '0.01',
  adoptedGain: '0.0049',
} as const

/** Official held-out scores on cricket 0.2.0-draft. Two-way Brier: a coin flip is 0.5. */
export const EXPERIMENT_SCORES = [
  { model: '0.2.0-draft', n: '602', accuracy: '0.5897', brier: '0.4658', logLoss: '0.6578', gain: '—', best: false },
  { model: 'Home', n: '602', accuracy: '0.6030', brier: '0.4637', logLoss: '0.6556', gain: '0.0022', best: false },
  { model: 'Calib', n: '602', accuracy: '0.5897', brier: '0.4635', logLoss: '0.6546', gain: '0.0032', best: false },
  {
    model: 'Both (home plus temperature)',
    n: '602',
    accuracy: '0.6030',
    brier: '0.4619',
    logLoss: '0.6529',
    gain: '0.0049',
    best: true,
  },
] as const

/** Training-window log loss for 0.2.0-draft and Both. Not the held-out table. */
export const EXPERIMENT_TRAIN_LOG_LOSS = { baseline: '0.6534', both: '0.6454' } as const

export const EXPERIMENT_FORMATS = [
  { id: 'test', label: 'Test', n: '17' },
  { id: 'odi', label: 'ODI', n: '81' },
  { id: 't20i', label: 'T20I', n: '504' },
] as const

type FormatScore = { accuracy: string; brier: string; logLoss: string }

/** Same 602 held-out matches, split by format. Accuracy, two-way Brier, log loss. */
export const EXPERIMENT_BY_FORMAT: readonly {
  model: string
  best: boolean
  test: FormatScore
  odi: FormatScore
  t20i: FormatScore
}[] = [
  {
    model: '0.2.0-draft',
    best: false,
    test: { accuracy: '0.4706', brier: '0.5029', logLoss: '0.6959' },
    odi: { accuracy: '0.5432', brier: '0.4899', logLoss: '0.6832' },
    t20i: { accuracy: '0.6012', brier: '0.4607', logLoss: '0.6525' },
  },
  {
    model: 'Home',
    best: false,
    test: { accuracy: '0.5294', brier: '0.4851', logLoss: '0.6780' },
    odi: { accuracy: '0.5556', brier: '0.4905', logLoss: '0.6850' },
    t20i: { accuracy: '0.6131', brier: '0.4587', logLoss: '0.6502' },
  },
  {
    model: 'Calib',
    best: false,
    test: { accuracy: '0.4706', brier: '0.5090', logLoss: '0.7020' },
    odi: { accuracy: '0.5432', brier: '0.4897', logLoss: '0.6828' },
    t20i: { accuracy: '0.6012', brier: '0.4577', logLoss: '0.6485' },
  },
  {
    model: 'Both (home plus temperature)',
    best: true,
    test: { accuracy: '0.5294', brier: '0.4843', logLoss: '0.6771' },
    odi: { accuracy: '0.5556', brier: '0.4888', logLoss: '0.6826' },
    t20i: { accuracy: '0.6131', brier: '0.4568', logLoss: '0.6473' },
  },
]

/**
 * Where a promoted version is stored. Kept here so the public component does not
 * name the live-data directory itself. The nightly job writes this file and
 * commits it when the run changes it.
 */
export const PROMOTED_VERSION_RECORD =
  'A promoted version is kept in data/live/track.json with its label, its parameters, the promotion date and the held-out gain. The nightly job commits that file to GitHub when the run changes it.'

/** Date-corrected chess 0.3.0-draft. Three outcomes, not two-way cricket. */
export const CHESS_SPLIT = {
  trainOccupiedFrom: '12 October 2023',
  trainOccupiedTo: '1 October 2025',
  calendarTrainThrough: '27 October 2025',
  calendarHeldOutFrom: '31 October 2025',
  heldOutOccupiedFrom: '1 November 2025',
  heldOutOccupiedTo: '25 October 2026',
  heldOutN: '627',
} as const

/** Held-out chess scores. Accuracy stays the saved decimal; the page shows it as a percentage. */
export const CHESS_HELD_OUT = [
  { model: 'Engine 0.3.0-draft', n: '627', accuracy: '0.6156', logLoss: '0.9255' },
  { model: 'Draw-rate baseline', n: '627', accuracy: '0.6156', logLoss: '0.9311' },
  { model: 'Three-way coin', n: '627', accuracy: null, logLoss: '1.0986' },
  { model: 'FIDE logistic', n: '627', accuracy: '0.2536', logLoss: '1.2853' },
] as const
