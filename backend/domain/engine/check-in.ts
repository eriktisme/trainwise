import { dayNumber } from './days'
import type { CheckInInput, CheckInQuestion, ReadinessInput } from './inputs'
import { painEasings } from './pain'
import {
  CHECK_IN_QUESTIONS,
  judgeReadiness,
  type Readiness,
  type ReadinessPartName,
} from './readiness'

/*
 * Whether to ask the Athlete how they feel today, and what. It asks only when
 * an answer could move today's Readiness on a day it matters, so most days
 * ask nothing. The README gives the basis of each choice.
 */

/** Which parts of Readiness each question speaks to, so only the questions about a part in doubt are asked. */
const SPEAKS_TO: Readonly<
  Record<CheckInQuestion, readonly ReadinessPartName[]>
> = {
  energy: ['sleep'],
  soreness: ['form'],
  motivation: ['form'],
  'perceived-readiness': ['resting-heart-rate', 'hrv'],
}

/** Why a part is in doubt: off its Usual Range, or not measured today against one. */
export type DoubtfulPart = {
  readonly part: ReadinessPartName
  readonly why: 'off' | 'missing'
}

export interface CheckIn {
  /** At least one, in the order they are asked. */
  readonly questions: readonly CheckInQuestion[]
  /** The parts of Readiness the questions are about, and why each is in doubt. */
  readonly doubts: readonly DoubtfulPart[]
}

const OFF_CODES: ReadonlySet<string> = new Set(['off', 'far-off'])

const doubtsOf = (readiness: Readiness): DoubtfulPart[] =>
  readiness.parts.flatMap(({ part, quality }): DoubtfulPart[] =>
    readiness.reasons.some(
      ({ code, params }) => OFF_CODES.has(code) && params.part === part
    )
      ? [{ part, why: 'off' }]
      : quality === 'today'
        ? []
        : [{ part, why: 'missing' }]
  )

const covers = (
  { startsOn, endsOn }: { startsOn: string; endsOn: string | null },
  today: number
) =>
  dayNumber(startsOn) <= today &&
  (endsOn === null || dayNumber(endsOn) >= today)

// Any Restriction already keeps today easy, so there is nothing an answer could ease.
const restricted = (
  { interruptions, painReports }: CheckInInput,
  today: number
) =>
  interruptions.some(
    (each) => each.restriction !== null && covers(each, today)
  ) ||
  painEasings(painReports).some(({ from, until }) =>
    covers({ startsOn: from, endsOn: until }, today)
  )

const withAnswers = (
  readiness: ReadinessInput,
  questions: readonly CheckInQuestion[]
): ReadinessInput => ({
  ...readiness,
  checkIn: questions.map((question) => ({ question, answer: 'worse' })),
})

/**
 * The Check-in to ask today, or null to ask nothing: only on a day with a
 * hard or long Workout, no Goal Event and no Restriction, while Readiness
 * is judged but neither easy only nor clear, and only the questions about
 * the parts in doubt, when answering them worse could move today's word.
 */
export const checkInFor = (input: CheckInInput): CheckIn | null => {
  const today = dayNumber(input.readiness.today)
  const kinds = input.workouts.map(({ kind }) => kind)
  if (
    kinds.includes('goal-event') ||
    !kinds.some((kind) => kind === 'hard' || kind === 'long') ||
    restricted(input, today)
  )
    return null
  const before = judgeReadiness({ ...input.readiness, checkIn: [] })
  if (before.judgement === null || before.judgement === 'easy-only') return null
  const doubts = doubtsOf(before)
  const questions = CHECK_IN_QUESTIONS.filter((question) =>
    doubts.some(({ part }) => SPEAKS_TO[question].includes(part))
  )
  if (questions.length === 0) return null
  const after = judgeReadiness(withAnswers(input.readiness, questions))
  return after.judgement === before.judgement ? null : { questions, doubts }
}
