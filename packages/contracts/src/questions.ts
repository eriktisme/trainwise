import { z } from 'zod'

import { ReportPain } from './pain'

/**
 * How an Activity departed from its Workout, which is why it was asked
 * about: cut short, stopped before every repeat was done, well off its pace
 * or power, or a heart rate well above the band for the pace or power held.
 */
export const QuestionReason = z.enum([
  'cut-short',
  'stopped',
  'off-target',
  'hard-heart-rate',
])

export type QuestionReason = z.infer<typeof QuestionReason>

/** The Athlete's answer, from a closed list, since it is their own account and may be health data. */
export const QuestionAnswer = z.enum([
  'on-purpose',
  'too-tired',
  'felt-harder',
  'it-hurt',
])

export type QuestionAnswer = z.infer<typeof QuestionAnswer>

/**
 * The one question TrainWise asks about an Activity that departed from its
 * Workout, as the phone keeps it on the Activity, with the Athlete's answer,
 * kept apart from what was measured.
 */
export const ActivityQuestion = z.object({
  /** Why it was asked, at least one, in this order: cut short, stopped, off target, hard heart rate. */
  reasons: z.array(QuestionReason).min(1).max(4),
  /** The last day, YYYY-MM-DD, it may be answered; after it, an unanswered one is no longer shown. */
  expiresOn: z.iso.date(),
  /** Null until the Athlete answers. */
  answer: QuestionAnswer.nullable(),
})

export type ActivityQuestion = z.infer<typeof ActivityQuestion>

/**
 * The payload of `answerActivityQuestion`, which gives or changes the answer.
 * "It hurt" carries the Pain Report it becomes, as `reportPain` takes one,
 * so it leads to the same Proposal.
 */
export const AnswerActivityQuestion = z.discriminatedUnion('answer', [
  z.object({
    activityId: z.uuid(),
    answer: QuestionAnswer.exclude(['it-hurt']),
  }),
  z.object({
    activityId: z.uuid(),
    answer: z.literal('it-hurt'),
    pain: ReportPain,
  }),
])

export type AnswerActivityQuestion = z.infer<typeof AnswerActivityQuestion>

/** Why the API refused an `answerActivityQuestion` Command. */
export const QuestionRefusal = z.enum([
  'activity not found',
  'question not waiting',
])
