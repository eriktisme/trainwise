import type { AccessEnded } from '@repo/contracts'

import { gotNoAnswer, type NoAnswer } from '@/api/status'
import { readConsents } from '@/consents/rows'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { coachTurns, consents, updateState } from '@/db/schema'
import { useAccessEnded } from '@/subscription/ended'
import { useToday } from '@/format/today'
import { dayOf } from '@/plan/days'

import { readNewestTurn } from './rows'
import { pausedUntil } from './turn'

export type CoachStatus =
  | { readonly kind: 'ready' }
  /** The Athlete's access ended, so what the Coach said is still there to read. */
  | { readonly kind: 'ended'; readonly what: AccessEnded }
  /** The Athlete has not turned the Coach on, so nothing goes to Anthropic. */
  | { readonly kind: 'off' }
  | { readonly kind: 'offline'; readonly why: NoAnswer }
  /** This month's limit is reached; `until` is the day it answers again, YYYY-MM-DD. */
  | { readonly kind: 'paused'; readonly until: string }

const readInputs = (db: Database) => ({
  failure: db.select().from(updateState).get()?.failure ?? null,
  newest: readNewestTurn(db),
  on: readConsents(db).coach === true,
})

const TABLES = [updateState, coachTurns, consents]

/** Whether the Coach can answer now: not once their access ended, before the Athlete turns it on, while TrainWise cannot be reached, nor once this month's limit is reached. */
export const useCoachStatus = (): CoachStatus => {
  const { failure, newest, on } = useLiveQuery(readInputs, TABLES)
  const ended = useAccessEnded()
  // Read again each day, so the Coach comes back on the day it resets.
  const until = pausedUntil(newest, dayOf(useToday()))
  if (ended !== undefined) return { kind: 'ended', what: ended }
  if (!on) return { kind: 'off' }
  if (until !== undefined) return { kind: 'paused', until }
  return gotNoAnswer(failure)
    ? { kind: 'offline', why: failure }
    : { kind: 'ready' }
}
