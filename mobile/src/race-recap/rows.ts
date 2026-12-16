import type { RaceResult } from '@repo/contracts'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import { readForecasts } from '@/forecast/rows'
import { readGoalEvents } from '@/goal-events/rows'
import { readInsights } from '@/insights/rows'
import { readProposals } from '@/plan/proposals'
import type { PhoneDatabase } from '@/update/update'

export type RaceRow = typeof schema.races.$inferSelect

/** Replaces the races with the last Update page's, which carries every one of the last six weeks, so an older one goes. */
export const replaceRaces = (
  tx: PhoneDatabase,
  given: readonly RaceResult[]
): void => {
  clearTable(tx, schema.races)
  for (const { goalEventId, resultSeconds, forecast } of given)
    tx.insert(schema.races)
      .values({ goalEventId, resultSeconds, forecast })
      .run()
}

/** What a race recap reads: the races, the Goal Events, the Insights about races, every Proposal on the phone and the Forecasts. */
export const readRaceInputs = (db: PhoneDatabase) => ({
  races: db.select().from(schema.races).all(),
  goalEvents: readGoalEvents(db),
  insights: readInsights(db).filter(
    ({ kind }) => kind === 'race-recap' || kind === 'next-goal-event'
  ),
  proposals: readProposals(db),
  forecasts: readForecasts(db),
})

export type RaceInputs = ReturnType<typeof readRaceInputs>

export const RACE_TABLES = [
  schema.races,
  schema.goalEvents,
  schema.insights,
  schema.proposals,
  schema.forecasts,
]

/** The Goal Events with a race result on the phone. */
export const readRacedIds = (db: PhoneDatabase): ReadonlySet<string> =>
  new Set(
    db
      .select({ id: schema.races.goalEventId })
      .from(schema.races)
      .all()
      .map(({ id }) => id)
  )

export const RACED_TABLES = [schema.races]
