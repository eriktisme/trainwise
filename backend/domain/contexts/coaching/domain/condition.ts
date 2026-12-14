import { type Condition, conditionOn } from '@/domain/engine'
import { dayIn } from '@/domain/platform/time-zone'

/** Condition at the end of `today`, counting each Activity on the day it started in `timeZone`. */
export const conditionAt = (
  activities: readonly { startedAt: Date; trainingLoad: number }[],
  today: string,
  timeZone: string
): Condition | null =>
  conditionOn(
    activities.map(({ startedAt, trainingLoad }) => ({
      day: dayIn(startedAt, timeZone),
      trainingLoad,
    })),
    today
  )
