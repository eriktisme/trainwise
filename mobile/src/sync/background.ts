import { ChangesPage } from '@repo/contracts'
import { AppState } from 'react-native'

import { callApi } from '@/api/client'
import { type Database, onDelete } from '@/db/database'

import { type FetchOutcome, fetchChanges } from './changes'

const running = new WeakMap<Database, Promise<FetchOutcome>>()

/**
 * Fetches what changed into the phone's database. Asking while a fetch is
 * running joins it, so a pull to refresh and the app coming to the front
 * never fetch the same page twice.
 */
export const fetchChangesNow = (db: Database): Promise<FetchOutcome> => {
  const current = running.get(db)
  if (current !== undefined) return current
  const next = fetchChanges({
    db,
    fetchPage: (cursor) =>
      callApi(
        cursor === null
          ? '/v1/changes'
          : `/v1/changes?cursor=${encodeURIComponent(cursor)}`,
        ChangesPage
      ),
  }).finally(() => running.delete(db))
  running.set(db, next)
  return next
}

/** Fetches what changed now, and each time the app comes back to the front, until the database is deleted. */
export const fetchChangesInBackground = (db: Database): void => {
  void fetchChangesNow(db)
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') void fetchChangesNow(db)
  })
  onDelete(db, () => subscription.remove())
}
