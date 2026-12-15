/** The model the Coach runs on, and the only one: never another Opus. */
export const COACH_MODEL = 'claude-opus-5-5'

/** What one Athlete's Conversations may spend on the model in a calendar month, in millionths of a dollar: $10. */
export const SPEND_CAP = 10_000_000

/** The share of the Spend Cap at which TrainWise is told, before the Athlete reaches it. */
const ALERT_SHARE = 0.8

/** Where the Coach stops working on its own, so what is left of the Spend Cap stays for the Athlete's own questions. */
export const NEAR_CAP = SPEND_CAP * ALERT_SHARE

// Millionths of a dollar per token, from Anthropic's price list; a cache write lasts the default 5 minutes.
const PRICE = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 } as const

// Any other model is counted at the dearest Opus price, so the Spend Cap never counts it short.
const DEAREST = {
  input: 5,
  output: 25,
  cacheRead: 0.5,
  cacheWrite: 6.25,
} as const

/** Roughly how many characters of streamed text make one token. */
export const CHARS_PER_TOKEN = 4

/** Whether `model` is Claude Opus 5.5, by its alias or a dated snapshot of it. */
export const isCoachModel = (model: string): boolean =>
  /^claude-opus-5-5(-\d+)?$/.test(model)

/** The tokens one call to the model used, as its answer reports them. */
export interface Usage {
  readonly input_tokens: number
  readonly output_tokens: number
  readonly cache_read_input_tokens?: number | null
  readonly cache_creation_input_tokens?: number | null
}

/** One call to the model as it answered, or as far as it got. */
export interface Called {
  /** The model that answered it. */
  readonly model: string
  readonly usage: Usage
}

/** Reported for a call another model answered, which the Coach never runs on. */
export class UnpricedModel extends Error {
  override name = 'UnpricedModel'
}

/** What one call to the model cost, in millionths of a dollar, rounded up. */
export const costOf = ({ model, usage }: Called): number => {
  const price = isCoachModel(model) ? PRICE : DEAREST
  return Math.ceil(
    usage.input_tokens * price.input +
      usage.output_tokens * price.output +
      (usage.cache_read_input_tokens ?? 0) * price.cacheRead +
      (usage.cache_creation_input_tokens ?? 0) * price.cacheWrite
  )
}

/**
 * The most a call may cost, held against the Spend Cap while it runs: what it
 * sends, `sentChars` characters at 4 a token priced as a prompt cache write,
 * the dearest way to read them, and `maxTokens` written.
 */
export const mostOf = (maxTokens: number, sentChars: number): number =>
  costOf({
    model: COACH_MODEL,
    usage: {
      input_tokens: 0,
      output_tokens: maxTokens,
      cache_creation_input_tokens: Math.ceil(sentChars / CHARS_PER_TOKEN),
    },
  })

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
  before < NEAR_CAP && after >= NEAR_CAP

/** Raised to Sentry when an Athlete has spent 80% of their Spend Cap; it names no one. */
export class SpendNearCap extends Error {
  override name = 'SpendNearCap'
}
