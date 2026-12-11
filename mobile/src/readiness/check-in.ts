import type { CheckIn, CheckInAnswer, RecordCheckIn } from '@repo/contracts'
import { and, eq, inArray } from 'drizzle-orm'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

import { isPart, isQuestion, type PartName, type Question } from './describe'

const CHECK_IN_ID = 1

export type CheckInRow = typeof schema.checkIns.$inferSelect

export const CHECK_IN_TABLES = [schema.checkIns]

/** One choice for a question, in the order they are offered: worse first, as the Readiness screen reads them. */
export interface CheckInChoice {
  readonly value: CheckInAnswer
  readonly label: string
}

const SCALE = (worse: string, better: string): readonly CheckInChoice[] => [
  { value: 'worse', label: worse },
  { value: 'usual', label: 'As usual' },
  { value: 'better', label: better },
]

/** Each question as the card asks it, with its choices against how the Athlete usually feels. */
export const CHECK_IN_QUESTIONS: Readonly<
  Record<
    Question,
    { readonly asked: string; readonly choices: readonly CheckInChoice[] }
  >
> = {
  energy: { asked: 'How is your energy?', choices: SCALE('Lower', 'Higher') },
  soreness: {
    asked: 'How sore are you?',
    choices: [
      ...SCALE('More sore', 'Less sore'),
      { value: 'it-hurts', label: 'It hurts' },
    ],
  },
  motivation: {
    asked: 'How motivated are you?',
    choices: SCALE('Lower', 'Higher'),
  },
  'perceived-readiness': {
    asked: 'How ready do you feel?',
    choices: SCALE('Worse', 'Better'),
  },
}

const SAVED: Readonly<Record<Question, Readonly<Record<string, string>>>> = {
  energy: {
    worse: 'energy lower',
    usual: 'energy as usual',
    better: 'energy higher',
  },
  soreness: {
    worse: 'more sore',
    usual: 'as sore as usual',
    better: 'less sore',
    'it-hurts': 'sore and it hurts',
  },
  motivation: {
    worse: 'less motivated',
    usual: 'motivated as usual',
    better: 'more motivated',
  },
  'perceived-readiness': {
    worse: 'feel worse',
    usual: 'feel as usual',
    better: 'feel better',
  },
}

const PART_WORDS: Readonly<Record<PartName, string>> = {
  sleep: 'sleep',
  'resting-heart-rate': 'resting heart rate',
  hrv: 'HRV',
  form: 'Form',
}

const listed = (words: readonly string[]): string =>
  words.length <= 1
    ? (words[0] ?? '')
    : `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`

/** The questions the phone has words for, in the order TrainWise asks them, each with its answer so far. */
export const askedOf = (
  checkIn: Pick<CheckInRow, 'questions' | 'answers'>
): { readonly question: Question; readonly answer: CheckInAnswer | null }[] =>
  checkIn.questions.filter(isQuestion).map((question) => ({
    question,
    answer:
      (checkIn.answers.find((each) => each.question === question)?.answer as
        | CheckInAnswer
        | undefined) ?? null,
  }))

/** Why it asks, from the parts measured off: "Your HRV is outside your usual range this morning." */
export const whyAsked = (checkIn: Pick<CheckInRow, 'doubts'>): string => {
  const parts = checkIn.doubts
    .map(({ part }) => part)
    .filter(isPart)
    .map((part) => PART_WORDS[part])
  if (parts.length === 0) return 'How you feel could change today’s Readiness.'
  return `Your ${listed(parts)} ${parts.length === 1 ? 'is' : 'are'} outside your usual range this morning, so how you feel could change today.`
}

/** What was said, in short: "Saved: energy lower, more sore." */
export const savedWords = (
  checkIn: Pick<CheckInRow, 'questions' | 'answers'>
) =>
  `Saved: ${askedOf(checkIn)
    .flatMap(({ question, answer }) =>
      answer === null ? [] : (SAVED[question][answer] ?? [])
    )
    .join(', ')}.`

/** Today's Check-in, or undefined when none is asked today, or none the phone has words for. */
export const checkInToday = (
  checkIn: CheckInRow | undefined,
  today: string
): CheckInRow | undefined =>
  checkIn !== undefined && checkIn.day === today && askedOf(checkIn).length > 0
    ? checkIn
    : undefined

/** True while a question the phone can ask has no answer yet. */
export const isWaiting = (checkIn: CheckInRow): boolean =>
  askedOf(checkIn).some(({ answer }) => answer === null)

export const readCheckIn = (db: PhoneDatabase): CheckInRow | undefined =>
  db.select().from(schema.checkIns).get()

/**
 * Replaces the phone's Check-in with the last Update page's: null when none
 * is asked today, so yesterday's never lingers.
 */
export const replaceCheckIn = (
  tx: PhoneDatabase,
  checkIn: CheckIn | null
): void => {
  const rows = checkIn === null ? [] : [{ id: CHECK_IN_ID, ...checkIn }]
  const held = tx.select().from(schema.confirmedCheckIns).all()
  if (JSON.stringify(held) === JSON.stringify(rows)) return
  for (const table of [schema.confirmedCheckIns, schema.checkIns]) {
    clearTable(tx, table)
    for (const row of rows) tx.insert(table).values(row).run()
  }
}

/** Gives or changes answers on the phone, keeping those it leaves out, as TrainWise does, so they show at once. */
export const applyRecordCheckIn = (
  tx: PhoneDatabase,
  { day, answers }: Pick<RecordCheckIn, 'day' | 'answers'>
): void => {
  const row = readCheckIn(tx)
  if (row?.day !== day) return
  const given = new Set(answers.map(({ question }) => question))
  tx.update(schema.checkIns)
    .set({
      answers: [
        ...row.answers.filter(({ question }) => !given.has(question as never)),
        ...answers,
      ],
    })
    .where(eq(schema.checkIns.id, CHECK_IN_ID))
    .run()
}

/** True while an answer has not yet come back from TrainWise, so today's Readiness does not hold it yet. */
export const readAnswerSending = (db: PhoneDatabase): boolean =>
  db
    .select({ id: schema.outbox.id })
    .from(schema.outbox)
    .where(
      and(
        eq(schema.outbox.name, 'recordCheckIn'),
        inArray(schema.outbox.status, ['waiting', 'accepted'])
      )
    )
    .get() !== undefined

export const ANSWER_SENDING_TABLES = [schema.outbox]
