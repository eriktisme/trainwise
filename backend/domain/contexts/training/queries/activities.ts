import { asc, eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { Activity } from '../domain/activity'
import { activities } from '../adapters/tables'

/** Every Activity of the Athlete a transaction is for, oldest first. */
export const activitiesOf = ({
  tx,
  athleteId,
}: AthleteScope): Promise<Activity[]> =>
  tx
    .select({
      id: activities.id,
      athleteId: activities.athleteId,
      sport: activities.sport,
      name: activities.name,
      startedAt: activities.startedAt,
      durationSeconds: activities.durationSeconds,
      distanceMeters: activities.distanceMeters,
      averageHeartRate: activities.averageHeartRate,
      averagePower: activities.averagePower,
      trainingLoad: activities.trainingLoad,
    })
    .from(activities)
    .where(eq(activities.athleteId, athleteId))
    .orderBy(asc(activities.startedAt), asc(activities.id))
