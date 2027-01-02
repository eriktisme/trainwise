import { updateOnHealthChanges } from '@/apple-health/apple-health'
import type { Database } from '@/db/database'
import { hevyReached } from '@/providers/hevy'
import { intervalsReached, rememberIntervals } from '@/providers/intervals'

import { updateInBackground, updateNow } from './background'
import { updateWhileClosed } from './while-closed'

/** Everything that keeps the phone's database in step with TrainWise, from the moment it opens. */
export const syncInBackground = (db: Database): void => {
  updateInBackground(db, () => {
    intervalsReached()
    hevyReached()
  })
  updateWhileClosed(db)
  rememberIntervals(db)
  updateOnHealthChanges(db, () => void updateNow(db))
}
