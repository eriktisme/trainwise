import { COMPLETED_SHARE, type Comparison, type InBand } from './comparison'
import { addDays } from './matching'

/** How an Activity departed from its Workout, in the order a question names them. */
export const QUESTION_REASONS = [
  'cut-short',
  'stopped',
  'off-target',
  'hard-heart-rate',
] as const

export type QuestionReason = (typeof QUESTION_REASONS)[number]

/** The Athlete's closed answers; "it hurt" becomes a Pain Report. */
export const QUESTION_ANSWERS = [
  'on-purpose',
  'too-tired',
  'felt-harder',
  'it-hurt',
] as const

export type QuestionAnswer = (typeof QUESTION_ANSWERS)[number]

/** The one question asked about an Activity, with the Athlete's answer, as the phone is sent it. */
export interface ActivityQuestion {
  readonly reasons: readonly QuestionReason[]
  /** The last day it may be answered, the Activity's own day plus QUESTION_DAYS. */
  readonly expiresOn: string
  readonly answer: QuestionAnswer | null
}

/** A question waits this many days after its Activity's day, then expires rather than pile up. */
export const QUESTION_DAYS = 3

// Past the band by more than this share of its edge is well off target, so a few seconds a kilometre never asks.
const WELL_OFF = 0.05
// A heart rate this share above its band, for a pace or power not above its own, is harder than it should be.
const HARD_HEART_RATE = 0.03

const under = (band: InBand, share: number): boolean =>
  // Pace is seconds per kilometre, so slower is a higher number; its verdict already says which way.
  band.verdict === 'under' &&
  (band.done < band.low * (1 - share) || band.done > band.high * (1 + share))

const above = (band: InBand, share: number): boolean =>
  band.done > band.high * (1 + share)

const atLeastHalf = <T>(steps: readonly T[], test: (step: T) => boolean) =>
  steps.length > 0 && steps.filter(test).length * 2 >= steps.length

/*
 * Whether an Activity matched to its Workout departed from it in a way only
 * the Athlete can explain, and how: cut short, stopped before every repeat,
 * well under its pace or power, or a heart rate well above its band while
 * the pace or power was not. Going faster or stronger than planned asks
 * nothing, since the answer would change no decision. Only the main part
 * counts, never the warm-up or cool-down, and a race, with no planned time,
 * is never asked about.
 */
export const reasonsToAsk = (comparison: Comparison): QuestionReason[] => {
  const reasons: QuestionReason[] = []
  const { time, steps } = comparison
  if (time === null) return reasons
  if (time.done < time.planned * COMPLETED_SHARE) reasons.push('cut-short')
  const main = (steps ?? []).filter(
    (step) => step.kind === 'work' || step.kind === 'steady'
  )
  if (main.some((step) => step.kind === 'work' && step.time === null))
    reasons.push('stopped')
  const targeted = main.flatMap((step) => {
    const target = step.power ?? step.pace
    return step.time === null || target === null
      ? []
      : [{ target, heartRate: step.heartRate }]
  })
  if (atLeastHalf(targeted, ({ target }) => under(target, WELL_OFF)))
    reasons.push('off-target')
  const withHeartRate = targeted.flatMap(({ target, heartRate }) =>
    heartRate === null ? [] : [{ target, heartRate }]
  )
  if (
    atLeastHalf(
      withHeartRate,
      ({ target, heartRate }) =>
        above(heartRate, HARD_HEART_RATE) && target.verdict !== 'over'
    )
  )
    reasons.push('hard-heart-rate')
  return reasons
}

/** The last day a question about an Activity on `day` may be answered. */
export const expiresOn = (day: string): string => addDays(day, QUESTION_DAYS)
