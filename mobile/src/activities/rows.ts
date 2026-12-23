import { desc } from 'drizzle-orm'

import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

export const ACTIVITY_TABLES = [schema.activities]

/** Every Activity on the phone, newest first. */
export const readActivities = (db: PhoneDatabase) =>
  db
    .select()
    .from(schema.activities)
    .orderBy(desc(schema.activities.startedAt))
    .all()

/** The Workout each Activity counts as, null for one that counts as none. */
export const readDone = (db: PhoneDatabase) =>
  db
    .select({ workoutId: schema.activities.workoutId })
    .from(schema.activities)
    .all()
