import {
  ACCEPTED,
  type MatchAnswer,
  type MatchRefusal,
  refused,
} from '../domain/match'
import { dayWhere } from '../domain/matching'
import type { QuestionAnswer } from '../domain/question'
import type { AthletesQuestions } from './ports'
import { type ReviewPorts, reviewAnswered } from './review'

/** The Athlete's answer to the question about an Activity; "it hurt" carries the Pain Report it becomes. */
export type QuestionAnswered<Pain extends { readonly id: string }> =
  | {
      readonly activityId: string
      readonly answer: Exclude<QuestionAnswer, 'it-hurt'>
    }
  | {
      readonly activityId: string
      readonly answer: 'it-hurt'
      readonly pain: Pain
    }

export interface AnswerPorts<Pain extends { readonly id: string }> extends Omit<
  ReviewPorts,
  'questions'
> {
  readonly questions: AthletesQuestions
  /** The pain rule, which keeps the Pain Report and offers the Proposal easing the coming days. */
  readonly reportPain: (pain: Pain) => Promise<void>
  /** The Athlete's IANA time zone, which dates the answer; null when their phone has sent none. */
  readonly timeZone: string | null
}

/*
 * Keeps the Athlete's answer as their own account, apart from what was
 * measured, so it never changes the Activity. They may change it while the
 * question waits. An answer made before the question expired, on the
 * Athlete's own calendar, counts, even when it arrives later, as from a
 * phone offline. "It hurt" always reaches the pain rule, even when the
 * question no longer waits, since everything that hears pain passes it on;
 * so it is accepted, and only the answer itself is not kept. A kept answer
 * lets the Workout Review of an Activity that stands out be written.
 */
export const answerQuestion = async <Pain extends { readonly id: string }>(
  ports: AnswerPorts<Pain>,
  answered: QuestionAnswered<Pain>,
  madeAt: Date
): Promise<MatchAnswer> => {
  const pain = answered.answer === 'it-hurt' ? answered.pain : null
  if (pain !== null) await ports.reportPain(pain)
  const why = await whyNotWaiting(
    ports.questions,
    ports.timeZone,
    answered,
    madeAt
  )
  const kept =
    why === undefined &&
    (await ports.questions.answer(
      answered.activityId,
      answered.answer,
      pain?.id ?? null
    ))
  if (kept) await reviewAnswered(ports, answered.activityId)
  if (kept || pain !== null) return ACCEPTED
  return refused(why ?? 'question not waiting')
}

const whyNotWaiting = async (
  questions: AthletesQuestions,
  timeZone: string | null,
  { activityId }: { readonly activityId: string },
  madeAt: Date
): Promise<MatchRefusal | undefined> => {
  const question = await questions.find(activityId)
  if (question === null)
    return (await questions.hasActivity(activityId))
      ? 'question not waiting'
      : 'activity not found'
  if (question.withdrawn || dayWhere(madeAt, timeZone) > question.expiresOn)
    return 'question not waiting'
  return undefined
}
