import type { CommandName, CommandPayload } from '@repo/contracts'
import { asc, getTableColumns, inArray, sql } from 'drizzle-orm'
import type { SQLiteTable } from 'drizzle-orm/sqlite-core'

import { reportError } from '@/crash-reports/report'
import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

/** What a Command does to the phone's own tables, the same each time it runs. */
export type Apply<N extends CommandName> = (
  tx: PhoneDatabase,
  payload: CommandPayload<N>
) => void

/** One apply for every Command, as `commands.ts` lists them. */
export type Applies = { readonly [N in CommandName]: Apply<N> }

/** Any registry of applies, such as a spec's own; a name it lacks changes nothing. */
export type AnyApplies = {
  readonly [name: string]:
    | ((tx: PhoneDatabase, payload: never) => void)
    | undefined
}

/**
 * Each table a Command may change, with the copy that holds what TrainWise
 * confirmed. A new one is added here, and in the migration that creates it.
 */
const REPLAYED: readonly {
  readonly shown: SQLiteTable
  readonly confirmed: SQLiteTable
}[] = [
  { shown: schema.activities, confirmed: schema.confirmedActivities },
  { shown: schema.goalEvents, confirmed: schema.confirmedGoalEvents },
  { shown: schema.availability, confirmed: schema.confirmedAvailability },
  { shown: schema.chosenSports, confirmed: schema.confirmedChosenSports },
  { shown: schema.coachSettings, confirmed: schema.confirmedCoachSettings },
  { shown: schema.consents, confirmed: schema.confirmedConsents },
  { shown: schema.interruptions, confirmed: schema.confirmedInterruptions },
  {
    shown: schema.seasonPlanVersions,
    confirmed: schema.confirmedSeasonPlanVersions,
  },
  { shown: schema.notPlanned, confirmed: schema.confirmedNotPlanned },
  { shown: schema.proposals, confirmed: schema.confirmedProposals },
  {
    shown: schema.thresholdProposals,
    confirmed: schema.confirmedThresholdProposals,
  },
  { shown: schema.painReports, confirmed: schema.confirmedPainReports },
  { shown: schema.checkIns, confirmed: schema.confirmedCheckIns },
  { shown: schema.insights, confirmed: schema.confirmedInsights },
  { shown: schema.conversations, confirmed: schema.confirmedConversations },
  { shown: schema.workoutReviews, confirmed: schema.confirmedWorkoutReviews },
  {
    shown: schema.exerciseChanges,
    confirmed: schema.confirmedExerciseChanges,
  },
  { shown: schema.exerciseMarks, confirmed: schema.confirmedExerciseMarks },
]

const columnsOf = (table: SQLiteTable) =>
  sql.join(
    Object.values(getTableColumns(table)).map((column) =>
      sql.identifier(column.name)
    ),
    sql`, `
  )

/** True when some Command still changes what screens show, so the tables need rebuilding after a change. */
export const hasPending = (tx: PhoneDatabase): boolean =>
  tx
    .select({ id: schema.outbox.id })
    .from(schema.outbox)
    .where(inArray(schema.outbox.status, ['waiting', 'accepted']))
    .get() !== undefined

/**
 * Runs what one Command does to the phone's tables inside a transaction. When
 * it throws, only what it wrote is taken back and the error is reported, so
 * one Command never stops the Updates and the changes after it.
 */
export const applyAlone = (tx: PhoneDatabase, apply: () => void): void => {
  tx.run(sql`savepoint command`)
  try {
    apply()
  } catch (error) {
    // Not drizzle's nested transaction, which hides a failure here: with a full disk SQLite may have ended the whole transaction, and nothing may be written after that.
    tx.run(sql`rollback to command`)
    reportError(error)
  }
  tx.run(sql`release command`)
}

/**
 * Rebuilds what screens show: what TrainWise confirmed, then every Command not
 * yet confirmed by an Update, accepted or waiting, applied again in order. So
 * a refused change disappears and an Update never overwrites a waiting one. One
 * that cannot be applied stays in the outbox, and shows once TrainWise confirms it.
 * Call it inside the transaction that changed the confirmed tables or the outbox.
 */
export const rebuild = (tx: PhoneDatabase, applies: AnyApplies): void => {
  for (const { shown, confirmed } of REPLAYED) {
    clearTable(tx, shown)
    tx.run(
      sql`insert into ${shown} (${columnsOf(shown)}) select ${columnsOf(confirmed)} from ${confirmed}`
    )
  }
  const pending = tx
    .select({ name: schema.outbox.name, payload: schema.outbox.payload })
    .from(schema.outbox)
    .where(inArray(schema.outbox.status, ['waiting', 'accepted']))
    .orderBy(asc(schema.outbox.position))
    .all()
  // The phone made each payload for its name, and a payload only ever gains optional fields.
  for (const { name, payload } of pending)
    applyAlone(tx, () => applies[name]?.(tx, payload as never))
}
