import { UpdatePage } from '@repo/contracts'
import { AppState } from 'react-native'

import { callApi } from '@/api/client'
import { type Database, onClose } from '@/db/database'
import { caughtUp, retryLater, sendInBackground, sendNow } from '@/outbox/send'

import {
  type UpdateOutcome,
  followsImport,
  readImportProgress,
  runUpdate,
} from './update'

const running = new WeakMap<Database, Promise<UpdateOutcome>>()
const followed = new WeakSet<Database>()
const nextFollow = new WeakMap<Database, ReturnType<typeof setTimeout>>()

// Often enough that a count climbing on Home looks alive, and few enough that an Import of hours costs little.
const FOLLOW_IMPORT_MS = 3000

/*
 * While an Import runs and the app is in front, Updates come every few
 * seconds, so its progress and the Activities it stores arrive as it goes.
 */
const followImport = (db: Database): void => {
  if (
    !followed.has(db) ||
    nextFollow.has(db) ||
    AppState.currentState !== 'active' ||
    !followsImport(readImportProgress(db))
  )
    return
  nextFollow.set(
    db,
    setTimeout(() => {
      nextFollow.delete(db)
      void updateNow(db)
    }, FOLLOW_IMPORT_MS)
  )
}

/**
 * Updates the phone's database now. Asking while an Update is running joins
 * it, so a pull to refresh and the app coming to the front never fetch the
 * same page twice.
 */
export const updateNow = (db: Database): Promise<UpdateOutcome> => {
  const current = running.get(db)
  if (current !== undefined) return current
  // The outbox goes first, so this Update already brings what TrainWise made of the changes just sent.
  const next = sendNow(db)
    .then(async (sent) => {
      const updated = await runUpdate({
        db,
        fetchPage: (cursor) =>
          callApi(
            cursor === null
              ? '/v1/updates'
              : `/v1/updates?cursor=${encodeURIComponent(cursor)}`,
            UpdatePage
          ),
      })
      if (sent.ok && updated.ok) caughtUp(db)
      // A failed send has already asked for a retry; a failed Update after a send that worked asks here.
      else if (
        sent.ok &&
        !updated.ok &&
        (updated.reason === 'offline' || updated.reason === 'failed')
      )
        retryLater(db)
      return updated
    })
    .finally(() => {
      running.delete(db)
      followImport(db)
    })
  running.set(db, next)
  return next
}

/**
 * Sends the outbox and updates now, each time the app comes back to the
 * front, when the phone gets signal back, and when a failed send is retried,
 * until the database closes.
 */
export const updateInBackground = (db: Database): void => {
  followed.add(db)
  sendInBackground(db, () => void updateNow(db))
  void updateNow(db)
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') void updateNow(db)
  })
  onClose(db, () => {
    subscription.remove()
    followed.delete(db)
    clearTimeout(nextFollow.get(db))
    nextFollow.delete(db)
  })
}
