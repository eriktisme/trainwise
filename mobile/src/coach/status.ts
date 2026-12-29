import { useLiveQuery } from '@/db/live-query'
import { coachTurns, consents } from '@/db/schema'
import { useAccessEnded } from '@/subscription/ended'
import { useToday } from '@/format/today'
import { dayOf } from '@/plan/days'
import { UPDATE_TABLES } from '@/update/state'

import { type CoachStatus, readStatusInputs, statusOf } from './limit'

export type { CoachStatus } from './limit'

const TABLES = [...UPDATE_TABLES, coachTurns, consents]

/** Whether the Coach can answer now, read again each day, so it comes back on the day the limit resets. */
export const useCoachStatus = (): CoachStatus => {
  const inputs = useLiveQuery(readStatusInputs, TABLES)
  const ended = useAccessEnded()
  return statusOf(inputs, dayOf(useToday()), ended)
}
