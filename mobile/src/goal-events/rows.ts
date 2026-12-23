import type { GoalEvent } from '@repo/contracts'
import { asc, eq } from 'drizzle-orm'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import type { Apply } from '@/outbox/replay'
import type { PhoneDatabase } from '@/update/update'

export type GoalEventRow = typeof schema.goalEvents.$inferSelect

export const toRow = (event: GoalEvent): GoalEventRow => ({
  id: event.id,
  name: event.name,
  date: event.date,
  sport: event.sport,
  distanceMeters: event.distanceMeters,
  climbingMeters: event.climbingMeters ?? null,
  courseType: event.courseType ?? null,
  priority: event.priority,
  minimumTargetSeconds:
    event.minimumTarget.kind === 'time' ? event.minimumTarget.seconds : null,
  stretchTargetSeconds: event.stretchTarget?.seconds ?? null,
})

export const fromRow = (row: GoalEventRow): GoalEvent => ({
  id: row.id,
  name: row.name,
  date: row.date,
  sport: row.sport,
  distanceMeters: row.distanceMeters,
  climbingMeters: row.climbingMeters,
  courseType: row.courseType,
  priority: row.priority,
  minimumTarget:
    row.minimumTargetSeconds === null
      ? { kind: 'finish' }
      : { kind: 'time', seconds: row.minimumTargetSeconds },
  stretchTarget:
    row.stretchTargetSeconds === null
      ? null
      : { kind: 'time', seconds: row.stretchTargetSeconds },
})

// A repeated add keeps what is there, as TrainWise does.
export const applyAdd: Apply<'addGoalEvent'> = (tx, event) => {
  tx.insert(schema.goalEvents).values(toRow(event)).onConflictDoNothing().run()
}

export const applyChange: Apply<'changeGoalEvent'> = (tx, event) => {
  const { id, climbingMeters, courseType, ...details } = toRow(event)
  // A change saved before the phone knew of a course leaves it out, which keeps the course, as TrainWise does.
  tx.update(schema.goalEvents)
    .set({
      ...details,
      ...(event.climbingMeters === undefined ? {} : { climbingMeters }),
      ...(event.courseType === undefined ? {} : { courseType }),
    })
    .where(eq(schema.goalEvents.id, id))
    .run()
}

export const applyRemove: Apply<'removeGoalEvent'> = (tx, { id }) => {
  tx.delete(schema.goalEvents).where(eq(schema.goalEvents.id, id)).run()
}

/** Replaces the Goal Events in `table`, the shown one or its confirmed copy, with an Update page's whole set. */
export const replaceGoalEvents = (
  tx: PhoneDatabase,
  table: typeof schema.goalEvents | typeof schema.confirmedGoalEvents,
  events: readonly GoalEvent[]
): void => {
  clearTable(tx, table)
  for (const event of events) tx.insert(table).values(toRow(event)).run()
}

export const GOAL_EVENT_TABLES = [schema.goalEvents]

/** The Athlete's Goal Events, soonest first. */
export const readGoalEvents = (db: PhoneDatabase): GoalEventRow[] =>
  db
    .select()
    .from(schema.goalEvents)
    .orderBy(asc(schema.goalEvents.date), asc(schema.goalEvents.id))
    .all()

/** One of the Athlete's Goal Events, or undefined when it is not on the phone. */
export const readGoalEvent = (
  db: PhoneDatabase,
  id: string
): GoalEventRow | undefined =>
  db.select().from(schema.goalEvents).where(eq(schema.goalEvents.id, id)).get()
