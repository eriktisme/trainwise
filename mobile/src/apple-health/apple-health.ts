import type { PhoneMeasure } from '@repo/contracts'
import * as Sentry from '@sentry/react-native'
import { lt } from 'drizzle-orm'

import { clearTable } from '@/db/clear'
import { type Database, onClose } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { appleHealth, appleHealthSent } from '@/db/schema'
import { newId } from '@/outbox/send'
import { addDays, dayOf } from '@/plan/days'
import type { PhoneDatabase } from '@/update/update'

import {
  askForHealth,
  healthAvailable,
  readHealth,
  stopWakingForHealth,
  wakeForHealth,
  watchHealth,
} from './health-store'
import { saveSummaries } from './sending'
import { HEALTH_DAYS, readFrom, summarise } from './summaries'

const ROW = 1

// The Import's Updates come every few seconds; Apple Health need not be read that often.
const READ_AT_MOST_EVERY_MS = 30_000

export type AppleHealthState =
  | { readonly status: 'unavailable' }
  | { readonly status: 'not asked' }
  | { readonly status: 'on' | 'off'; readonly since: Date }

/** The newest day TrainWise was sent of a measure, and its value. */
export interface Received {
  readonly day: string
  readonly value: number
}

const readRow = (db: Database) => db.select().from(appleHealth).get()

const isOn = (db: Database): boolean => readRow(db)?.on ?? false

const readState = (db: Database): AppleHealthState => {
  if (!healthAvailable()) return { status: 'unavailable' }
  const row = readRow(db)
  if (row === undefined) return { status: 'not asked' }
  return { status: row.on ? 'on' : 'off', since: row.since }
}

const readReceived = (
  db: Database
): Partial<Record<PhoneMeasure, Received>> => {
  const newest: Partial<Record<PhoneMeasure, Received>> = {}
  for (const { day, measure, value } of db.select().from(appleHealthSent).all())
    if ((newest[measure]?.day ?? '') < day) newest[measure] = { day, value }
  return newest
}

const STATE_TABLES = [appleHealth]
const RECEIVED_TABLES = [appleHealthSent]

/** Whether this phone reads Apple Health, and the newest day sent of each measure, read live. */
export const useAppleHealth = () => ({
  state: useLiveQuery(readState, STATE_TABLES),
  received: useLiveQuery(readReceived, RECEIVED_TABLES),
})

const lastRead = new WeakMap<Database, number>()
const changed = new WeakSet<Database>()
const listeners = new WeakMap<Database, () => void>()
const unwatch = new WeakMap<Database, () => void>()

/**
 * Reads the last 43 days of Apple Health and saves what is new or changed
 * as `recordWellness` Commands, which the outbox sends. Does nothing while it
 * is off, and at most every half a minute unless Apple Health said it changed.
 */
export const readAppleHealth = async (db: Database): Promise<void> => {
  if (!healthAvailable() || !isOn(db)) return
  const now = new Date()
  const last = lastRead.get(db)
  if (
    !changed.has(db) &&
    last !== undefined &&
    now.getTime() - last < READ_AT_MOST_EVERY_MS
  )
    return
  lastRead.set(db, now.getTime())
  changed.delete(db)
  const samples = await readHealth(readFrom(now), now)
  // Turned off while reading: nothing more is sent.
  if (!isOn(db)) return
  saveSummaries(db, summarise(samples, now), { newId, now })
  db.delete(appleHealthSent)
    .where(lt(appleHealthSent.day, addDays(dayOf(now), -HEALTH_DAYS)))
    .run()
}

const watch = (db: Database) => {
  const listener = listeners.get(db)
  if (listener === undefined || unwatch.has(db)) return
  unwatch.set(
    db,
    watchHealth(() => {
      changed.add(db)
      listener()
    })
  )
}

const stopWatching = (db: Database) => {
  unwatch.get(db)?.()
  unwatch.delete(db)
}

/**
 * Calls `update` whenever Apple Health has something new while it is on,
 * including when iOS wakes the app for it, until the database closes.
 */
export const updateOnHealthChanges = (db: Database, update: () => void) => {
  listeners.set(db, update)
  if (healthAvailable() && isOn(db)) watch(db)
  onClose(db, () => {
    stopWatching(db)
    listeners.delete(db)
  })
}

const setOn = (db: PhoneDatabase, on: boolean) => {
  const row = { id: ROW, on, since: new Date() }
  db.insert(appleHealth)
    .values(row)
    .onConflictDoUpdate({ target: appleHealth.id, set: row })
    .run()
}

/**
 * Asks iOS for the three kinds, then reads from Apple Health from now on.
 * Turning it on again sends the whole 43 days again, so nothing missed while
 * it was off stays missing.
 */
export const turnOnAppleHealth = async (db: Database): Promise<void> => {
  await askForHealth()
  db.transaction((tx) => {
    setOn(tx, true)
    clearTable(tx, appleHealthSent)
  })
  changed.add(db)
  watch(db)
  wakeForHealth().catch((error: unknown) => Sentry.captureException(error))
}

/** Stops reading and sending; what TrainWise already has stays. */
export const turnOffAppleHealth = async (db: Database): Promise<void> => {
  setOn(db, false)
  stopWatching(db)
  await stopWakingForHealth()
}
