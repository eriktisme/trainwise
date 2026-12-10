import { z } from 'zod'

import { ReportPain } from './pain'

/** What a Check-in may ask, each about how the Athlete feels today against how they usually do. */
export const CheckInQuestion = z.enum([
  'energy',
  'soreness',
  'motivation',
  'perceived-readiness',
])

export type CheckInQuestion = z.infer<typeof CheckInQuestion>

/** An answer from a short closed scale, against how the Athlete usually feels; only soreness may hurt. */
export const CheckInAnswer = z.enum(['worse', 'usual', 'better', 'it-hurts'])

export type CheckInAnswer = z.infer<typeof CheckInAnswer>

// A word a later engine may add, open, so a new question never stops an older phone's Update.
const EngineWord = z.string().min(1).max(64)

/**
 * Today's Check-in as an Update brings it: the questions TrainWise asks,
 * only those whose answer could change today, and the Athlete's answers.
 */
export const CheckIn = z.object({
  /** The Athlete's own day it is for, and the last day it may be answered. */
  day: z.iso.date(),
  /** At least one, in the order the phone asks them; the phone skips one it has no words for. */
  questions: z.array(EngineWord).min(1).max(10),
  /** The parts of Readiness measured off, each with `why` `off`, which the phone may word as why it asks. */
  doubts: z.array(z.object({ part: EngineWord, why: EngineWord })).max(20),
  /** The Athlete's answer to each question answered so far. */
  answers: z
    .array(z.object({ question: EngineWord, answer: EngineWord }))
    .max(10),
})

export type CheckIn = z.infer<typeof CheckIn>

/**
 * The payload of `recordCheckIn`, which gives or changes answers to the
 * Check-in of `day`; a question left out keeps its answer. Soreness that
 * hurts carries the Pain Report it becomes, as `reportPain` takes one, so
 * it leads to the same Proposal.
 */
export const RecordCheckIn = z
  .object({
    day: z.iso.date(),
    answers: z
      .array(z.object({ question: CheckInQuestion, answer: CheckInAnswer }))
      .min(1)
      .max(4),
    pain: ReportPain.optional(),
  })
  .refine(
    ({ answers }) =>
      new Set(answers.map(({ question }) => question)).size === answers.length,
    { message: 'Each question is answered once.' }
  )
  .refine(
    ({ answers, pain }) =>
      answers.every(
        ({ question, answer }) =>
          answer !== 'it-hurts' ||
          (question === 'soreness' && pain !== undefined)
      ) &&
      (pain === undefined ||
        answers.some(({ answer }) => answer === 'it-hurts')),
    { message: 'Only soreness may hurt, and then it carries the pain.' }
  )

export type RecordCheckIn = z.infer<typeof RecordCheckIn>

/** Why the API refused a `recordCheckIn` Command. */
export const CheckInRefusal = z.enum([
  'check-in not found',
  'check-in expired',
  'question not asked',
])
