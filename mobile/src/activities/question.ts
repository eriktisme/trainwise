import {
  type ActivityQuestion,
  type QuestionAnswer,
  type QuestionReason,
  QuestionRefusal,
} from '@repo/contracts'
import { and, eq, inArray } from 'drizzle-orm'

import * as schema from '@/db/schema'
import { formatDuration, formatWeekday } from '@/format/format'
import { dateOf } from '@/plan/days'
import type { Sport } from '@/ui/sport'
import type { PhoneDatabase } from '@/update/update'

import type { Comparison } from './compare'

/** The four answers, in the order they are offered. */
export const QUESTION_ANSWERS: readonly {
  readonly value: QuestionAnswer
  readonly label: string
}[] = [
  { value: 'on-purpose', label: 'On purpose' },
  { value: 'too-tired', label: 'Too tired' },
  { value: 'it-hurt', label: 'It hurt' },
  { value: 'felt-harder', label: 'Felt harder than it should' },
]

const YOUR_VIEW: Readonly<Record<QuestionAnswer, string>> = {
  'on-purpose': 'You said it was on purpose.',
  'too-tired': 'You said you were too tired.',
  'felt-harder': 'You said it felt harder than it should.',
  'it-hurt': 'You said it hurt, and told TrainWise where.',
}

/** What the Athlete said, in a sentence, for the Your view box. */
export const yourView = (answer: QuestionAnswer): string => YOUR_VIEW[answer]

const minutesOf = (seconds: number) => Math.round(seconds / 60)

const cutShort = (time: Comparison['time']): string => {
  if (time === null) return 'It ended early.'
  // "32 of 45 minutes" reads at a glance; past an hour each side needs its own unit.
  if (time.planned < 3600)
    return `It ended at ${minutesOf(time.done)} of ${minutesOf(time.planned)} minutes.`
  return `It ended at ${formatDuration(time.done)} of ${formatDuration(time.planned)}.`
}

const stopped = (steps: Comparison['steps']): string => {
  const work = (steps ?? []).filter(({ kind }) => kind === 'work')
  const done = work.filter(({ time }) => time !== null).length
  if (work.length === 0) return 'It stopped before every repeat was done.'
  return `It stopped after ${done} of ${work.length} repeats.`
}

const GAPS: Readonly<
  Record<
    QuestionReason,
    (comparison: Comparison | null, sport: Sport) => string
  >
> = {
  'cut-short': (comparison) => cutShort(comparison?.time ?? null),
  stopped: (comparison) => stopped(comparison?.steps ?? null),
  'off-target': (_, sport) =>
    sport === 'cycling'
      ? 'Most of the work was below the planned power.'
      : 'Most of the work was slower than the planned pace.',
  'hard-heart-rate': (_, sport) =>
    `Your heart rate ran above its band for the ${sport === 'cycling' ? 'power' : 'pace'} you held.`,
}

/** What was measured against the planned Workout, when the Activity matched one. */
export const comparisonOf = ({
  match,
}: Pick<typeof schema.activities.$inferSelect, 'match'>): Comparison | null =>
  match !== null && 'comparison' in match ? match.comparison : null

/**
 * The measured gap the question is about, in plain words, from the first
 * reason TrainWise gave, which is the plainest: "It ended at 32 of 45 minutes."
 */
export const gapOf = (
  question: ActivityQuestion,
  comparison: Comparison | null,
  sport: Sport
): string => GAPS[question.reasons[0] ?? 'cut-short'](comparison, sport)

/** True while the question waits for an answer: asked, unanswered and not past its last day. */
export const isWaiting = (
  question: ActivityQuestion | null,
  today: string
): question is ActivityQuestion =>
  question !== null && question.answer === null && question.expiresOn >= today

/** True while an answer may still be given or changed, as TrainWise refuses one after the last day. */
export const isOpen = (
  question: ActivityQuestion | null,
  today: string
): question is ActivityQuestion =>
  question !== null && question.expiresOn >= today

/** "until Friday", or "until today" on its last day. */
export const untilWords = (expiresOn: string, today: string): string =>
  expiresOn === today
    ? 'until today'
    : `until ${formatWeekday(dateOf(expiresOn))}`

/** The newest Activity whose question still waits, the one Home asks; activities come newest first. */
export const newestWaiting = <
  A extends { readonly question: ActivityQuestion | null },
>(
  activities: readonly A[],
  today: string
): A | undefined =>
  activities.find(({ question }) => isWaiting(question, today))

/** Gives or changes the answer on the phone, so it shows at once, with or without signal. */
export const setAnswer = (
  tx: PhoneDatabase,
  activityId: string,
  answer: QuestionAnswer
): void => {
  const row = tx
    .select({ question: schema.activities.question })
    .from(schema.activities)
    .where(eq(schema.activities.id, activityId))
    .get()
  if (row?.question == null) return
  tx.update(schema.activities)
    .set({ question: { ...row.question, answer } })
    .where(eq(schema.activities.id, activityId))
    .run()
}

/**
 * Forgets answers refused because the question had closed once the question
 * can no longer be answered or is gone, so a notice the Athlete never opened
 * the Activity to read does not stay in the outbox for good.
 */
export const forgetClosedAnswers = (db: PhoneDatabase, today: string): void => {
  const refused = db
    .select({ id: schema.outbox.id, payload: schema.outbox.payload })
    .from(schema.outbox)
    .where(
      and(
        eq(schema.outbox.status, 'refused'),
        eq(schema.outbox.name, 'answerActivityQuestion'),
        eq(schema.outbox.reason, QuestionRefusal.enum['question not waiting'])
      )
    )
    .all()
  const gone = refused.filter(({ payload }) => {
    const { activityId } = payload as { readonly activityId: string }
    const question = db
      .select({ question: schema.activities.question })
      .from(schema.activities)
      .where(eq(schema.activities.id, activityId))
      .get()?.question
    return !isOpen(question ?? null, today)
  })
  if (gone.length === 0) return
  db.delete(schema.outbox)
    .where(
      inArray(
        schema.outbox.id,
        gone.map(({ id }) => id)
      )
    )
    .run()
}
