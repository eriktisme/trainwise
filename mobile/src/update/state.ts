import * as schema from '@/db/schema'

import type { PhoneDatabase } from './update'

export const UPDATE_TABLES = [schema.updateState]

/** When the phone last caught up with TrainWise and what stopped the last Update; undefined before its first. */
export const readUpdate = (db: PhoneDatabase) =>
  db.select().from(schema.updateState).get()
