import { useSyncExternalStore } from 'react'

import { useDatabase } from '@/db/context'
import type { Database } from '@/db/database'

import { updateNow } from './background'
import { type Wait, waitUntil } from './wait'

const EVERY_MS = 3000
// The jobs Worker usually answers in seconds; past a minute, asking every few seconds no longer helps.
const SLOW_AFTER_MS = 60_000
const SLOW_EVERY_MS = 30_000

const waits = new WeakMap<Database, Map<string, Wait>>()

const waitFor = (
  db: Database,
  key: string,
  done: (db: Database) => boolean
): Wait => {
  const forDb = waits.get(db) ?? new Map<string, Wait>()
  waits.set(db, forDb)
  const existing = forDb.get(key)
  if (existing !== undefined) return existing
  const wait = waitUntil({
    done: () => done(db),
    update: () => updateNow(db),
    everyMs: EVERY_MS,
    slowAfterMs: SLOW_AFTER_MS,
    slowEveryMs: SLOW_EVERY_MS,
    now: Date.now,
  })
  forDb.set(key, wait)
  return wait
}

const nothing = () => undefined

/**
 * Updates the phone every few seconds while the screen is open and `done`
 * says what it waits for has not arrived, such as the first Thresholds
 * after connecting, then every half minute, for as long as the screen stays
 * open. `key` names what is waited for, so the same wait is kept across renders.
 */
export const useUpdatesUntil = (
  key: string,
  done: (db: Database) => boolean
): void => {
  const db = useDatabase()
  const wait = waitFor(db, key, done)
  useSyncExternalStore(wait.subscribe, nothing)
}
