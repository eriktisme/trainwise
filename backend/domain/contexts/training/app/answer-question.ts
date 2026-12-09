import { ACCEPTED, type MatchAnswer, refused } from '../domain/match'
import { dayOf } from '../domain/matching'
import type { QuestionAnswer } from '../domain/question'
import type { AthletesQuestions } from './ports'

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

export interface AnswerPorts<Pain extends { readonly id: string }> {
  readonly questions: AthletesQuestions
  /** The pain rule, which keeps the Pain Report and offers the Proposal easing the coming days. */
  readonly reportPain: (pain: Pain) => Promise<void>
}

/*
 * Keeps the Athlete's answer as their own account, apart from what was
 * measured, so it never changes the Activity, and hands "it hurt" to the
 * pain rule, so it leads to the same Proposal as reporting pain. They may
 * change it while the question waits. An answer made before the question
 * expired counts, even when it arrives later, as from a phone offline.
 */
export const answerQuestion = async <Pain extends { readonly id: string }>(
  ports: AnswerPorts<Pain>,
  answered: QuestionAnswered<Pain>,
  madeAt: Date
): Promise<MatchAnswer> => {
  const question = await ports.questions.find(answered.activityId)
  if (question === null)
    return (await ports.questions.hasActivity(answered.activityId))
      ? refused('question not waiting')
      : refused('activity not found')
  if (question.withdrawn || dayOf(madeAt) > question.expiresOn)
    return refused('question not waiting')
  const pain = answered.answer === 'it-hurt' ? answered.pain : null
  await ports.questions.answer(
    answered.activityId,
    answered.answer,
    pain?.id ?? null
  )
  if (pain !== null) await ports.reportPain(pain)
  return ACCEPTED
}
