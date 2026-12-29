import { utcDayOf } from '@/domain/platform/time-zone'
/** The model the Coach runs on, and the only one: never another Opus. */
export const COACH_MODEL = 'claude-opus-5-5'

/** What one Athlete's Conversations may spend on the model in a calendar month, in millionths of a dollar: $10, unless the owner raised it for that month. */
export const SPEND_CAP = 10_000_000

/** The most the owner may raise one Athlete's Spend Cap to for one month: $15. */
export const HIGHEST_SPEND_CAP = 15_000_000

/** Where an Athlete stands in one month, read together, so a cap raised while a turn runs counts from its next call. */
export interface Spend {
  /** What their calls cost, with the most any running one may. */
  readonly spentMicros: number
  /** Their own Spend Cap of that month. */
  readonly capMicros: number
}

/** The share of the Spend Cap at which TrainWise is told, before the Athlete reaches it. */
const ALERT_SHARE = 0.8

/** Where the Coach stops working on its own, so what is left of the Athlete's Spend Cap stays for their own questions. */
export const nearCapOf = (capMicros: number): number =>
  Math.round(capMicros * ALERT_SHARE)

export const isNearCap = ({ spentMicros, capMicros }: Spend): boolean =>
  spentMicros >= nearCapOf(capMicros)

// Millionths of a dollar per token, from Anthropic's price list; a cache write lasts 5 minutes, or an hour at twice the input price.
const PRICE = {
  input: 4,
  output: 20,
  cacheRead: 0.2,
  cacheWrite: 5,
  cacheWriteHour: 8,
} as const

// Any other model is counted at the dearest Opus price, so the Spend Cap never counts it short.
const DEAREST = {
  input: 5,
  output: 25,
  cacheRead: 0.5,
  cacheWrite: 6.25,
  cacheWriteHour: 10,
} as const

// The Message Batches API bills every token at half, cache reads and writes included.
const BATCH_SHARE = 0.5

/** Roughly how many characters of streamed text make one token; hidden thinking streams none, so a call that broke off counts without it. */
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
  /** How the cache writes split by how long they last; without it, every one lasts 5 minutes. */
  readonly cache_creation?: {
    readonly ephemeral_1h_input_tokens: number
  } | null
}

/** One call to the model as it answered, or as far as it got. */
export interface Called {
  /** The model that answered it. */
  readonly model: string
  readonly usage: Usage
  /** Sent through the Message Batches API, which bills half. */
  readonly batch?: boolean
}

/** Reported for a call another model answered, which the Coach never runs on. */
export class UnpricedModel extends Error {
  override name = 'UnpricedModel'
}

/** What one call to the model cost, in millionths of a dollar, rounded up. */
export const costOf = ({ model, usage, batch = false }: Called): number => {
  const price = isCoachModel(model) ? PRICE : DEAREST
  const hour = usage.cache_creation?.ephemeral_1h_input_tokens ?? 0
  return Math.ceil(
    (usage.input_tokens * price.input +
      usage.output_tokens * price.output +
      (usage.cache_read_input_tokens ?? 0) * price.cacheRead +
      ((usage.cache_creation_input_tokens ?? 0) - hour) * price.cacheWrite +
      hour * price.cacheWriteHour) *
      (batch ? BATCH_SHARE : 1)
  )
}

/**
 * The most a call may cost, held against the Spend Cap while it runs: what it
 * sends, `sentChars` characters at 4 a token priced as a prompt cache write,
 * the dearest way to read them, and `maxTokens` written; a call in a batch
 * writes the hour-long cache, at batch prices.
 */
export const mostOf = (
  maxTokens: number,
  sentChars: number,
  batch = false
): number => {
  const written = Math.ceil(sentChars / CHARS_PER_TOKEN)
  return costOf({
    model: COACH_MODEL,
    usage: {
      input_tokens: 0,
      output_tokens: maxTokens,
      cache_creation_input_tokens: written,
      cache_creation: { ephemeral_1h_input_tokens: batch ? written : 0 },
    },
    batch,
  })
}

/** The first moment of the calendar month `now` is in, in UTC, from which spend counts. */
export const monthStartOf = (now: Date): Date =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))

/** The first day of the next month, when the Spend Cap starts over, as YYYY-MM-DD. */
export const resumesOn = (now: Date): string =>
  utcDayOf(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))

/** Whether spending moved from below the alert share of the Spend Cap, as it is now, to at or past it. */
export const crossesAlert = (beforeMicros: number, now: Spend): boolean =>
  beforeMicros < nearCapOf(now.capMicros) && isNearCap(now)

/** Raised to Sentry when an Athlete has spent 80% of their Spend Cap; it names no one. */
export class SpendNearCap extends Error {
  override name = 'SpendNearCap'
}
