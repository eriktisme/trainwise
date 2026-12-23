import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

export const DELIVERY_TABLES = [schema.workoutDeliveries]

/** Where each Workout stands on its way to the watch, as the last Update said. */
export const readDeliveries = (db: PhoneDatabase) =>
  db.select().from(schema.workoutDeliveries).all()
