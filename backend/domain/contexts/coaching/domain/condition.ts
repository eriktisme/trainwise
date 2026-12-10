import { type Condition, conditionOn } from '@/domain/engine'
import { dayIn } from '@/domain/platform/time-zone'

export { CONDITION_DAYS } from '@/domain/engine'

/** Condition at the end of the Athlete's today, counting each Activity on the day it started where they are. */
export const conditionAt = (
  activities: readonly { startedAt: Date; trainingLoad: number }[],
  now: Date,
  timeZone: string
): Condition | null =>
  conditionOn(
    activities.map(({ startedAt, trainingLoad }) => ({
      day: dayIn(startedAt, timeZone),
      trainingLoad,
    })),
    dayIn(now, timeZone)
  )
