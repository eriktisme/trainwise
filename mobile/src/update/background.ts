import { UpdatePage } from '@repo/contracts'
import { AppState } from 'react-native'

import { callApi } from '@/api/client'
import { type Database, onDelete } from '@/db/database'

import { type UpdateOutcome, runUpdate } from './update'

const running = new WeakMap<Database, Promise<UpdateOutcome>>()

/**
 * Updates the phone's database now. Asking while an Update is running joins
 * it, so a pull to refresh and the app coming to the front never fetch the
 * same page twice.
 */
export const updateNow = (db: Database): Promise<UpdateOutcome> => {
  const current = running.get(db)
  if (current !== undefined) return current
  const next = runUpdate({
    db,
    fetchPage: (cursor) =>
      callApi(
        cursor === null
          ? '/v1/updates'
          : `/v1/updates?cursor=${encodeURIComponent(cursor)}`,
        UpdatePage
      ),
  }).finally(() => running.delete(db))
  running.set(db, next)
  return next
}

/** Updates now, and each time the app comes back to the front, until the database is deleted. */
export const updateInBackground = (db: Database): void => {
  void updateNow(db)
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') void updateNow(db)
  })
  onDelete(db, () => subscription.remove())
}
