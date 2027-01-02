import { desc } from 'drizzle-orm'

import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

export const ACTIVITY_TABLES = [schema.activities]

/** Every Activity on the phone, newest first, with only what a list shows: years of them, each with its laps and curves, is slow to read. */
export const readActivities = (db: PhoneDatabase) =>
  db
    .select({
      id: schema.activities.id,
      name: schema.activities.name,
      sport: schema.activities.sport,
      startedAt: schema.activities.startedAt,
      durationSeconds: schema.activities.durationSeconds,
      distanceMeters: schema.activities.distanceMeters,
      trainingLoad: schema.activities.trainingLoad,
      effort: schema.activities.effort,
      workoutId: schema.activities.workoutId,
      match: schema.activities.match,
      question: schema.activities.question,
    })
    .from(schema.activities)
    .orderBy(desc(schema.activities.startedAt))
    .all()

/** The Workout each Activity counts as, null for one that counts as none. */
export const readDone = (db: PhoneDatabase) =>
  db
    .select({ workoutId: schema.activities.workoutId })
    .from(schema.activities)
    .all()
