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
  // The models the server-side fallback may answer with.
  'claude-opus-5': { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  'claude-opus-4-8': { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
}

// A model not listed is priced as the dearest fallback, so spend is never counted short.
const UNLISTED: Price = {
  input: 5,
  output: 25,
  cacheRead: 0.5,
  cacheWrite: 6.25,
}

interface Tokens {
  readonly input_tokens: number
  readonly output_tokens: number
  readonly cache_read_input_tokens?: number | null
  readonly cache_creation_input_tokens?: number | null
}

/** The tokens one call to the model used, as its answer reports them. */
export interface Usage extends Tokens {
  /** Each attempt within the call, by the model that ran it. */
  readonly iterations?:
    | readonly (Tokens & {
        readonly model?: string | null
      })[]
    | null
}

/** One call to the model as it answered, or as far as it got. */
export interface Called {
  /** The model that answered it. */
  readonly model: string
  readonly usage: Usage
}

const priced = (model: string, tokens: Tokens): number => {
  const price = PRICES[model] ?? UNLISTED
  return (
    tokens.input_tokens * price.input +
    tokens.output_tokens * price.output +
    (tokens.cache_read_input_tokens ?? 0) * price.cacheRead +
    (tokens.cache_creation_input_tokens ?? 0) * price.cacheWrite
  )
}

/**
 * What one call to the model cost, in millionths of a dollar, rounded up.
 * The top-level usage covers only the attempt that answered, so a call the
 * fallback finished is priced from its iterations, each at its own model.
 */
export const costOf = ({ model, usage }: Called): number => {
  const attempts = usage.iterations ?? []
  return Math.ceil(
    attempts.length === 0
      ? priced(model, usage)
      : attempts.reduce(
          (sum, attempt) => sum + priced(attempt.model ?? model, attempt),
          0
        )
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
