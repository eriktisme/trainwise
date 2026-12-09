/** The model the Coach runs on. */
export const COACH_MODEL = 'claude-opus-5-5'

/** What one Athlete's Conversations may spend on the model in a calendar month, in millionths of a dollar: $10. */
export const SPEND_CAP = 10_000_000

/** The share of the Spend Cap at which TrainWise is told, before the Athlete reaches it. */
const ALERT_SHARE = 0.8

interface Price {
  readonly input: number
  readonly output: number
  readonly cacheRead: number
  readonly cacheWrite: number
}

// Millionths of a dollar per token, from Anthropic's price list; a cache write lasts the default 5 minutes.
const PRICES: Readonly<Record<string, Price>> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
}

// A fallback model is priced as the dearest one could be, so spend is never counted short.
const UNLISTED: Price = {
  input: 5,
  output: 25,
  cacheRead: 0.5,
  cacheWrite: 6.25,
}

/** The tokens one call to the model used, as its answer reports them. */
export interface Usage {
  readonly input_tokens: number
  readonly output_tokens: number
  readonly cache_read_input_tokens?: number | null
  readonly cache_creation_input_tokens?: number | null
}

/** What one call to the model cost, in millionths of a dollar, rounded up. */
export const costOf = (model: string, usage: Usage): number => {
  const price = PRICES[model] ?? UNLISTED
  return Math.ceil(
    usage.input_tokens * price.input +
      usage.output_tokens * price.output +
      (usage.cache_read_input_tokens ?? 0) * price.cacheRead +
      (usage.cache_creation_input_tokens ?? 0) * price.cacheWrite
  )
}

/** The first moment of the calendar month `now` is in, in UTC, from which spend counts. */
export const monthStartOf = (now: Date): Date =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))

/** The first day of the next month, when the Spend Cap starts over, as YYYY-MM-DD. */
export const resumesOn = (now: Date): string =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
    .toISOString()
    .slice(0, 10)

/** Whether spending moved from below the alert share of the Spend Cap to at or past it. */
export const crossesAlert = (before: number, after: number): boolean =>
  before < SPEND_CAP * ALERT_SHARE && after >= SPEND_CAP * ALERT_SHARE

/** Dollars with cents, for the Coach to read. */
export const dollars = (micros: number): string =>
  `$${(Math.max(0, micros) / 1_000_000).toFixed(2)}`

/** Raised to Sentry when an Athlete has spent 80% of their Spend Cap; it names no one. */
export class SpendNearCap extends Error {
  override name = 'SpendNearCap'
}
