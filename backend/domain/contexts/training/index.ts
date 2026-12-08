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
  type ActivityChanges,
  activitiesOf,
  activitiesStartedBetween,
  activityChangesAfter,
  type StoredPosition,
} from './queries/activities'

export const recordActivities = (
  athlete: AthleteScope,
  activities: readonly NewActivity[]
): Promise<number> => postgresAthletesActivities(athlete).record(activities)

/** Stores each Activity once under its Provider's ID, replacing what it held when the Provider changed it. */
export const recordActivitiesFrom = (
  athlete: AthleteScope,
  provider: string,
  activities: readonly ProviderActivity[],
  options?: { readonly notRemovedAfter?: number }
): Promise<number> =>
  postgresAthletesActivities(athlete).recordFrom(provider, activities, options)

/** Removes the Activities a Provider deleted, so the phone's next Update removes them too. */
export const removeActivitiesFrom = (
  athlete: AthleteScope,
  provider: string,
  providerActivityIds: readonly string[]
): Promise<number> =>
  postgresAthletesActivities(athlete).removeFrom(provider, providerActivityIds)

/** Removes everything a Provider sent, as when the Athlete connects another account there. */
export const removeEveryActivityFrom = (
  athlete: AthleteScope,
  provider: string
): Promise<number> =>
  postgresAthletesActivities(athlete).removeEveryOneFrom(provider)

/** The last place the Athlete's Update has handed out, to tell later removals from earlier ones. */
export const updatePositionOf = (athlete: AthleteScope): Promise<number> =>
  postgresAthletesActivities(athlete).position()

/** Gives a place in the Update to every row still without one. */
export const numberWaitingActivities = (athlete: AthleteScope): Promise<void> =>
  postgresAthletesActivities(athlete).numberWaiting()
