import type { InputChange, NotPlanned } from '@repo/contracts'
import { eq } from 'drizzle-orm'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import { formatDayOfYear, formatDays } from '@/format/format'
import type { Apply } from '@/outbox/replay'
import type { PhoneDatabase } from '@/update/update'

import { dateOf } from './days'

export type NotPlannedRow = typeof schema.notPlanned.$inferSelect

/** Replaces both copies with what an Update page says the plan leaves out; null clears it. */
export const replaceNotPlanned = (
  tx: PhoneDatabase,
  notPlanned: NotPlanned | null
): void => {
  for (const table of [schema.confirmedNotPlanned, schema.notPlanned]) {
    clearTable(tx, table)
    if (notPlanned !== null)
      tx.insert(table)
        .values({
          draftId: notPlanned.draftId,
          declinedAt: new Date(notPlanned.declinedAt),
          changes: notPlanned.changes,
        })
        .run()
  }
}

/**
 * Takes the Draft off the phone and says what the plan leaves out, as
 * TrainWise does once it has the decline. Only a Draft waiting beside a
 * plan in force is declined, since a first plan has nothing to keep.
 */
export const applyDecline: Apply<'declineSeasonPlan'> = (tx, { id }) => {
  const rows = tx.select().from(schema.seasonPlanVersions).all()
  const draft = rows.find((row) => row.id === id && !row.approved)
  if (draft === undefined || !rows.some((row) => row.approved)) return
  tx.delete(schema.seasonPlanVersions)
    .where(eq(schema.seasonPlanVersions.id, id))
    .run()
  clearTable(tx, schema.notPlanned)
  if (draft.changes.length > 0)
    tx.insert(schema.notPlanned)
      .values({
        draftId: id,
        // Dated when applied; the Update after it brings when TrainWise recorded it.
        declinedAt: new Date(),
        changes: draft.changes,
      })
      .run()
}

export const readNotPlanned = (db: PhoneDatabase): NotPlannedRow | undefined =>
  db.select().from(schema.notPlanned).get()

const day = (date: string, today: string) =>
  formatDayOfYear(dateOf(date), dateOf(today))

const days = (from: string, until: string | null, today: string) =>
  until === null
    ? `from ${day(from, today)}`
    : `from ${formatDays(dateOf(from), dateOf(until), dateOf(today))}`

/**
 * One change as a line of the "Not in your plan" note, such as "Spring
 * Marathon, 11 April" or "Time off, 3 to 9 March"; undefined for a kind this
 * build has no words for.
 */
export const changeLine = (
  change: InputChange,
  today: string
): string | undefined => {
  const { kind, name, date, endsOn = null } = change
  if (
    kind.startsWith('goal-event-') &&
    name !== undefined &&
    date !== undefined
  )
    return kind === 'goal-event-removed'
      ? `${name}, removed`
      : `${name}, ${day(date, today)}`
  if (kind.startsWith('time-off-') && date !== undefined)
    return kind === 'time-off-removed'
      ? `Time off ${days(date, endsOn, today)}, removed`
      : `Time off ${days(date, endsOn, today)}`
  return {
    availability: 'When you can train',
    sports: 'Your sports',
    thresholds: 'Your Thresholds',
    pain: 'Pain you reported',
  }[kind]
}

// "Spring Marathon", "your time off from 3 to 9 March", as a phrase in a sentence.
const phrase = (change: InputChange, today: string): string | undefined => {
  const { kind, name, date, endsOn = null } = change
  if (kind === 'goal-event-added' && name !== undefined) return name
  if (kind === 'goal-event-changed' && name !== undefined)
    return `the change to ${name}`
  if (kind === 'goal-event-removed' && name !== undefined)
    return `removing ${name}`
  if (kind === 'time-off-added' && date !== undefined)
    return `time off ${days(date, endsOn, today)}`
  if (kind === 'time-off-changed' && date !== undefined)
    return `your changed time off ${days(date, endsOn, today)}`
  if (kind === 'time-off-removed' && date !== undefined)
    return `removing your time off ${days(date, endsOn, today)}`
  return {
    availability: 'your new availability',
    sports: 'your sports',
    thresholds: 'your new Thresholds',
    pain: 'the pain you reported',
  }[kind]
}

const and = (parts: readonly string[]): string =>
  parts.length <= 1
    ? (parts[0] ?? '')
    : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`

const added = (change: InputChange) =>
  change.kind === 'goal-event-added' || change.kind === 'time-off-added'

/**
 * Why a Draft waits, for its card: "Drafted 18 December after you added
 * Spring Marathon and time off from 3 to 9 March." When it brings back
 * changes declined before, it says so in a sentence of its own.
 */
export const draftedFrom = (
  draftedAt: Date,
  changes: readonly InputChange[],
  today: string
): string => {
  const drafted = `Drafted ${formatDayOfYear(draftedAt, dateOf(today))}`
  const words = (list: readonly InputChange[]) =>
    list.flatMap((change) => phrase(change, today) ?? [])
  const fresh = changes.filter((change) => change.declinedBefore !== true)
  const again = words(
    changes.filter((change) => change.declinedBefore === true)
  )
  const lead =
    fresh.length === 0
      ? `${drafted} from your latest changes.`
      : `${drafted} after you ${fresh.every(added) ? 'added' : 'changed'} ${and(words(fresh))}.`
  return again.length === 0
    ? lead
    : `${lead} It also holds ${and(again)}, which you declined before.`
}
