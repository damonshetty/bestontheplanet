export const PLAY_COPY = {
  device: 'Streaks, sound and weekly calls stay on this device. There is no account and no leaderboard.',
  sound: 'Sound is off until you turn it on. Nothing plays by itself.',
  sameDay: 'Everyone gets the same puzzle on the UK date.',
  noStake: 'A weekly call is compared with the locked forecast and with the result once that result is in. Nothing is won or lost.',
  demo: 'Demonstration. These names are fictional and are not a real result.',
  howToFirst: 'How to play comes first. Sound stays off unless you turn it on.',
  earlier: 'These fixtures already have a result, so a call stored now is marked immediately. It was not made beforehand.',
} as const

const BANNED =
  /\b(bets?|betting|odds|wagers?|wagering|stakes?|staking|payouts?|bookmakers?|bookies?|gambling|cash|jackpot|money)\b/i

/** True when copy uses betting or money language. */
export function hasBettingLanguage(text: string): boolean {
  return BANNED.test(text)
}
