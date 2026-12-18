import type { Insight } from '@repo/contracts'
import { eq, inArray } from 'drizzle-orm'

import { clearTable } from '@/db/clear'
import { readGoalEvents } from '@/goal-events/rows'
import { readWaitingProposals } from '@/plan/proposals'
import { readThresholdProposals } from '@/thresholds/proposals'
import * as schema from '@/db/schema'
import type { Apply } from '@/outbox/replay'
import type { PhoneDatabase } from '@/update/update'

export type InsightRow = typeof schema.insights.$inferSelect

/** Replaces both copies with the last Update page's Insights, since it carries every open one the Athlete has not dismissed. */
export const replaceInsights = (
  tx: PhoneDatabase,
  given: readonly Insight[]
): void => {
  for (const table of [schema.confirmedInsights, schema.insights]) {
    clearTable(tx, table)
    for (const { id, kind, reason, suggests, raisedOn, win, notifies } of given)
      tx.insert(table)
        .values({ id, kind, reason, suggests, raisedOn, win, notifies })
        .run()
  }
}

/** Takes a dismissed Insight off this phone at once; TrainWise stops sending it, so every other phone drops it at its next Update. */
export const applyDismissInsight: Apply<'dismissInsight'> = (tx, { id }) => {
  tx.delete(schema.insights).where(eq(schema.insights.id, id)).run()
}

/** The open Insights on the phone, oldest first, as TrainWise sent them. */
export const readInsights = (db: PhoneDatabase): InsightRow[] =>
  db.select().from(schema.insights).all()

/** The Insights and what their words and links depend on: the Proposals of either kind still waiting here, each Goal Event's name, and the runs and rides a new best is worded from. */
export const readInsightInputs = (db: PhoneDatabase) => ({
  rows: readInsights(db),
  proposals: new Set(readWaitingProposals(db).map(({ id }) => id)),
  thresholdProposals: new Set(
    readThresholdProposals(db)
      .filter(({ answer }) => answer === null)
      .map(({ id }) => id)
  ),
  goalEvents: new Map(readGoalEvents(db).map(({ id, name }) => [id, name])),
  bestsActivities: db
    .select({
      id: schema.activities.id,
      sport: schema.activities.sport,
      startedAt: schema.activities.startedAt,
      bestEfforts: schema.activities.bestEfforts,
      powerCurve: schema.activities.powerCurve,
      bestsHidden: schema.activities.bestsHidden,
      hiddenEfforts: schema.activities.hiddenEfforts,
    })
    .from(schema.activities)
    .where(inArray(schema.activities.sport, ['running', 'cycling']))
    .all(),
})

export type InsightInputs = ReturnType<typeof readInsightInputs>

export const INSIGHT_TABLES = [
  schema.insights,
  schema.activities,
  schema.proposals,
  schema.thresholdProposals,
  schema.goalEvents,
]
