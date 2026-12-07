import { useSyncExternalStore } from 'react'

import { useDatabase } from '@/db/context'
import type { Database } from '@/db/database'

import { updateNow } from './background'
import { type Wait, waitUntil, type Waiting } from './wait'

const EVERY_MS = 3000
// The jobs Worker usually answers in seconds; past this, something is wrong enough to say so.
const LIMIT_MS = 60_000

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
    limitMs: LIMIT_MS,
    now: Date.now,
  })
  forDb.set(key, wait)
  return wait
}

/**
 * Updates the phone every few seconds while the screen is open and `done`
 * says what it waits for has not arrived, such as the first Thresholds
 * after connecting, and gives up after a minute. `key` names what is
 * waited for, so the same wait is kept across renders.
 */
export const useUpdatesUntil = (
  key: string,
  done: (db: Database) => boolean
): { readonly state: Waiting; readonly retry: () => void } => {
  const db = useDatabase()
  const wait = waitFor(db, key, done)
  const state = useSyncExternalStore(wait.subscribe, wait.state)
  return { state, retry: wait.retry }
}
