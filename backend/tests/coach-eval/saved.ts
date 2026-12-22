import { createHash } from 'node:crypto'

import type { Transcript } from './grade'
import type { SeededAthlete } from './situations'

/*
 * What a full run's Coach answered, kept so a push that changes only what
 * judges the Coach is graded on the same answers, without asking it again.
 * It holds the Synthetic Athletes' data only, and no key.
 */

/** One turn as it is graded, with what the report says of it. */
export interface AnsweredTurn extends Transcript {
  readonly faults: readonly string[]
  readonly rejected: readonly string[]
}

/** One run of a situation: every turn of its Conversation. */
export interface Answered {
  readonly key: string
  readonly run: number
  readonly turns: readonly AnsweredTurn[]
}

export interface Answers {
  /** The Coach that gave them. */
  readonly fingerprint: string
  /** The CI run that asked for them, as its address. */
  readonly from: string
  /** The Athletes as that run seeded them, since what a good answer calls holds their IDs. */
  readonly athletes: Readonly<Record<string, SeededAthlete>>
  readonly answered: readonly Answered[]
}

const digestOf = (answers: unknown) =>
  createHash('sha256').update(JSON.stringify(answers)).digest('hex')

export const sealed = (answers: Answers): string =>
  JSON.stringify({ digest: digestOf(answers), answers })

/** The saved answers of this Coach; it throws on another's, and on a file cut short or edited since it was saved. */
export const opened = (text: string, fingerprint: string): Answers => {
  const { digest, answers } = JSON.parse(text) as {
    digest?: string
    answers?: Answers
  }
  if (answers === undefined || digest !== digestOf(answers))
    throw new Error('The saved answers are not as they were saved.')
  if (answers.fingerprint !== fingerprint)
    throw new Error(
      `The saved answers are of the Coach ${answers.fingerprint}, not ${fingerprint}.`
    )
  return answers
}
