import type { AthleteScope } from '@/domain/db/connection'

import type { NewActivity, ProviderActivity } from './domain/activity'
import { postgresAthletesActivities } from './adapters/postgres'

export type {
  Activity,
  NewActivity,
  ProviderActivity,
  Sport,
} from './domain/activity'
export { SPORTS } from './domain/activity'
export {
  type ActivitiesStored,
  activitiesOf,
  activitiesStartedBetween,
  activitiesStoredAfter,
  type StoredPosition,
} from './queries/activities'

export const recordActivities = (
  athlete: AthleteScope,
  activities: readonly NewActivity[]
): Promise<number> => postgresAthletesActivities(athlete).record(activities)

/** Stores each Activity once under its Provider's ID, so the same history arriving twice changes nothing. */
export const recordActivitiesFrom = (
  athlete: AthleteScope,
  provider: string,
  activities: readonly ProviderActivity[]
): Promise<number> =>
  postgresAthletesActivities(athlete).recordFrom(provider, activities)
