export const PLAY_COPY = {
  device: 'Your streak, sound setting and weekly picks stay on this device. There is no account and no leaderboard.',
  sound: 'Sound is off until you turn it on. Nothing plays by itself.',
  sameDay: 'Everyone plays the same puzzle on a given UK date.',
  noStake: 'Your pick is compared with our locked forecast, and with the result once it is in. Nothing is won or lost.',
  demo: 'Demonstration. These names are fictional and are not a real result.',
  howToFirst: 'Read how to play first. Sound stays off unless you turn it on.',
  earlier: 'These matches already have a result, so a pick you save now is marked straight away. It was not made before the match.',
} as const

const BANNED =
  /\b(bets?|betting|odds|wagers?|wagering|stakes?|staking|payouts?|bookmakers?|bookies?|gambling|cash|jackpot|money)\b/i

/** True when copy uses betting or money language. */
export function hasBettingLanguage(text: string): boolean {
  return BANNED.test(text)
}
