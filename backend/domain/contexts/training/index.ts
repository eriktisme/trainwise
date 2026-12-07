import type { AthleteScope } from '@/domain/db/connection'

import type { NewActivity } from './domain/activity'
import { postgresAthletesActivities } from './adapters/postgres'

export type { Activity, NewActivity, Sport } from './domain/activity'
export { SPORTS } from './domain/activity'
export { activitiesOf } from './queries/activities'

/**
 * Records Activities for the Athlete a transaction is bound to, skipping any
 * already recorded, and answers how many were new.
 */
export const recordActivities = (
  athlete: AthleteScope,
  activities: readonly NewActivity[]
): Promise<number> => postgresAthletesActivities(athlete).record(activities)
