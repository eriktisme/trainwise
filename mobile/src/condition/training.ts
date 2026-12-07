import type { Database } from '@/db/database'
import { activities } from '@/db/schema'

/** What Home's and Analytics' Fitness and Fatigue read, one live query both share. */
export const readTraining = (db: Database) =>
  db
    .select({
      sport: activities.sport,
      startedAt: activities.startedAt,
      durationSeconds: activities.durationSeconds,
      trainingLoad: activities.trainingLoad,
    })
    .from(activities)
    .all()

export const TRAINING_TABLES = [activities]

/** Said in place of Fitness and Fatigue while an Activity's Training Load has not come in. */
export const LOADS_PENDING = 'Fitness and Fatigue appear after the next update.'
