import type { AccessEnded } from '@repo/contracts'

import { readConsents } from '@/consents/rows'
import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { coachTurns, consents } from '@/db/schema'
import { useAccessEnded } from '@/subscription/ended'
import { useToday } from '@/format/today'
import { dayOf } from '@/plan/days'
import { readUpdate, UPDATE_TABLES } from '@/update/state'

import { readNewestTurn } from './rows'
import { pausedUntil } from './turn'

export type CoachStatus =
  | { readonly kind: 'ready' }
  /** The Athlete's access ended, so what the Coach said is still there to read. */
  | { readonly kind: 'ended'; readonly what: AccessEnded }
  /** The Athlete has not turned the Coach on, so nothing goes to Anthropic. */
  | { readonly kind: 'off' }
  | { readonly kind: 'offline' }
  /** This month's limit is reached; `until` is the day it answers again, YYYY-MM-DD. */
  | { readonly kind: 'paused'; readonly until: string }

const readInputs = (db: Database) => ({
  update: readUpdate(db),
  newest: readNewestTurn(db),
  on: readConsents(db).coach === true,
})

const TABLES = [...UPDATE_TABLES, coachTurns, consents]

/** Whether the Coach can answer now: not once their access ended, before the Athlete turns it on, with no signal, nor once this month's limit is reached. */
export const useCoachStatus = (): CoachStatus => {
  const { update, newest, on } = useLiveQuery(readInputs, TABLES)
  const ended = useAccessEnded()
  // Read again each day, so the Coach comes back on the day it resets.
  const until = pausedUntil(
    newest,
    dayOf(useToday()),
    update?.coachLimitRaisedAt ?? null
  )
  if (ended !== undefined) return { kind: 'ended', what: ended }
  if (!on) return { kind: 'off' }
  if (until !== undefined) return { kind: 'paused', until }
  return update?.failure === 'offline' ? { kind: 'offline' } : { kind: 'ready' }
}
