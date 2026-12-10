import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { coachTurns, updateState } from '@/db/schema'
import { useToday } from '@/format/today'
import { dayOf } from '@/plan/days'

import { readNewestTurn } from './rows'
import { pausedUntil } from './turn'

export type CoachStatus =
  | { readonly kind: 'ready' }
  | { readonly kind: 'offline' }
  /** This month's limit is reached; `until` is the day it answers again, YYYY-MM-DD. */
  | { readonly kind: 'paused'; readonly until: string }

const readInputs = (db: Database) => ({
  failure: db.select().from(updateState).get()?.failure ?? null,
  newest: readNewestTurn(db),
})

const TABLES = [updateState, coachTurns]

/** Whether the Coach can answer now: not with no signal, nor once this month's limit is reached. */
export const useCoachStatus = (): CoachStatus => {
  const { failure, newest } = useLiveQuery(readInputs, TABLES)
  // Read again each day, so the Coach comes back on the day it resets.
  const until = pausedUntil(newest, dayOf(useToday()))
  if (until !== undefined) return { kind: 'paused', until }
  return failure === 'offline' ? { kind: 'offline' } : { kind: 'ready' }
}
