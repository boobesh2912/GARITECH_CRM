/** Original motivational lines (no attributions needed). One per day, same for everyone. */
export const QUOTES = [
  'Every call is a coin flip you are getting better at. Flip more coins.',
  'The "no" you hear today is rent on the "yes" you get next week.',
  'Nobody remembers the 30 calls you made. They remember the one that turned into a client.',
  'Small daily reps beat big "someday" plans. Do the reps.',
  'Your bank account is a scoreboard for the work you did when nobody clapped.',
  'Be so consistent that luck gets tired of ignoring you.',
  'One more call. One more follow-up. That is the whole secret, bestie.',
  'Money follows attention. Put yours on the next lead.',
  'Rejection is just the algorithm testing if you really want it.',
  'A follow-up sent today is a client signed in a month.',
  'You are not behind. You are building. Keep stacking days.',
  'Sell the outcome, serve the person, and the revenue shows up.',
  'Discipline is a love language you speak to your future self.',
  'Hot leads go cold when you scroll. Dial instead.',
  'Make it simple, make it daily, make it count.',
  'The grind is only boring until the first invoice hits. Then it is a plot twist.',
  'Everyone wants the glow-up. Few want the 4 pm follow-up calls. Be few.',
  'Your next big client is currently sitting in your lead list. Go say hi.',
  'Done beats perfect. Sent beats drafted. Called beats planned.',
  'Earn it, log it, repeat. The numbers never lie and neither do you.',
  'Be the reason someone\'s business finally gets seen.',
  'Today\'s effort is next month\'s salary. Zero pressure, full commitment.',
] as const

export function quoteOfTheDay(date = new Date()): string {
  const day = Math.floor(date.getTime() / 86_400_000)
  return QUOTES[day % QUOTES.length]!
}

/** Whole days since 1970 — drives the "one per day" rotation (same for everyone). */
export function dayNumber(date = new Date()): number {
  return Math.floor(date.getTime() / 86_400_000)
}
