/**
 * Feature switches. Every public-facing contributor feature is OFF unless the
 * environment says exactly 'on'. Labels match the decision list for Damon.
 */
type Env = Record<string, string | undefined>

export const SETTINGS = {
  publicResults: {
    env: 'BOTP_PUBLIC_RESULTS',
    label: '[BOTP PUBLIC RESULTS TBC]',
    help: 'Public log-a-result and propose-a-category forms, and public contributor credit. Off by default.',
  },
  publicWidget: {
    env: 'BOTP_PUBLIC_WIDGET',
    label: '[BOTP PUBLIC WIDGET TBC]',
    help: 'The embeddable top 10 widget and the /widgets page. Off by default.',
  },
  reviewerCredit: {
    env: 'BOTP_REVIEWER_CREDIT',
    label: '[BOTP REVIEWER CREDIT TBC]',
    help: 'The "Config reviewed by" section on method pages, naming outside reviewers. Off by default.',
  },
} as const

function on(env: Env, key: string): boolean {
  return env[key] === 'on'
}

export function publicResultsEnabled(env: Env = process.env): boolean {
  return on(env, SETTINGS.publicResults.env)
}

export function reviewerCreditEnabled(env: Env = process.env): boolean {
  return on(env, SETTINGS.reviewerCredit.env)
}

export function publicWidgetEnabled(env: Env = process.env): boolean {
  return on(env, SETTINGS.publicWidget.env)
}

/**
 * Nothing a contributor sends is published without a moderator, at any trust level.
 * This is a constant on purpose: changing it needs a code change and Damon's yes.
 */
export const AUTO_PUBLISH_SUBMISSIONS = false
