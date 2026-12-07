import type { AthleteScope } from '@/domain/db/connection'

import type { NewActivity } from './domain/activity'
import { postgresAthletesActivities } from './adapters/postgres'

export type { Activity, NewActivity, Sport } from './domain/activity'
export { SPORTS } from './domain/activity'
export {
  type ActivitiesStored,
  activitiesOf,
  activitiesStoredAfter,
  type StoredPosition,
} from './queries/activities'

export const recordActivities = (
  athlete: AthleteScope,
  activities: readonly NewActivity[]
): Promise<number> => postgresAthletesActivities(athlete).record(activities)
