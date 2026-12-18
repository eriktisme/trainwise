import type { PhoneMeasure } from '@repo/contracts'
import * as Sentry from '@sentry/react-native'
import { and, eq, lt } from 'drizzle-orm'

import { clearTable } from '@/db/clear'
import { readConsents } from '@/consents/rows'
import { type Database, onClose } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { appleHealth, appleHealthSent, outbox } from '@/db/schema'
import { newId } from '@/outbox/send'
import { addDays, dayOf } from '@/plan/days'
import type { PhoneDatabase } from '@/update/update'

import {
  askForHealth,
  healthAvailable,
  healthReadable,
  readHealth,
  sealed,
  stopWakingForHealth,
  wakeForHealth,
  watchHealth,
} from './health-store'
import { type LastRead, readDue, saveSummaries } from './sending'
import { HEALTH_DAYS, readFrom, summarise } from './summaries'

const ROW = 1

export type AppleHealthState =
  | { readonly status: 'unavailable' }
  | { readonly status: 'not asked' }
  | { readonly status: 'on' | 'off'; readonly since: Date }

/** The newest day TrainWise accepted of a measure, and its value. */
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
  for (const { day, measure, value } of db
    .select()
    .from(appleHealthSent)
    .where(eq(appleHealthSent.accepted, true))
    .all())
    if ((newest[measure]?.day ?? '') < day) newest[measure] = { day, value }
  return newest
}

// Whether summaries wait in the outbox, such as with no signal, so the screen says they are on their way.
const readSending = (db: Database): boolean =>
  db
    .select({ id: outbox.id })
    .from(outbox)
    .where(and(eq(outbox.name, 'recordWellness'), eq(outbox.status, 'waiting')))
    .get() !== undefined

const STATE_TABLES = [appleHealth]
const RECEIVED_TABLES = [appleHealthSent]
const SENDING_TABLES = [outbox]

/** Whether this phone reads Apple Health, the newest day TrainWise accepted of each measure, and whether more waits to go, read live. */
export const useAppleHealth = () => ({
  state: useLiveQuery(readState, STATE_TABLES),
  received: useLiveQuery(readReceived, RECEIVED_TABLES),
  sending: useLiveQuery(readSending, SENDING_TABLES),
})

const lastRead = new WeakMap<Database, LastRead>()
const changed = new WeakSet<Database>()
const listeners = new WeakMap<Database, () => void>()
const unwatch = new WeakMap<Database, () => void>()

/**
 * Reads the last 43 days of Apple Health and saves what is new or changed
 * as `recordWellness` Commands, which the outbox sends. Does nothing while it
 * is off, while the phone is locked, or when `readDue` says it is not due.
 * `opened` says the Athlete opened the app for this read, so the night they
 * woke from is over.
 */
export const readAppleHealth = async (
  db: Database,
  { opened }: { readonly opened: boolean }
): Promise<void> => {
  // Nothing is read before the Athlete agrees to TrainWise using their health data.
  if (
    !healthAvailable() ||
    !isOn(db) ||
    !readConsents(db).healthData ||
    !(await healthReadable())
  )
    return
  const now = new Date()
  const wasChanged = changed.has(db)
  if (
    !readDue({
      last: lastRead.get(db),
      now: now.getTime(),
      changed: wasChanged,
      opened,
    })
  )
    return
  lastRead.set(db, { at: now.getTime(), opened })
  changed.delete(db)
  let samples
  try {
    samples = await readHealth(readFrom(now), now)
  } catch (error) {
    if (!(await sealed(error))) throw error
    // Locked meanwhile: not now, and the next read tries again.
    lastRead.delete(db)
    if (wasChanged) changed.add(db)
    return
  }
  // Turned off while reading: nothing more is sent.
  if (!isOn(db)) return
  saveSummaries(db, summarise(samples, now, { opened }), { newId, now })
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
 * including when iOS wakes the app for it, until the database closes. Then,
 * as on signing out or erasing the account, iOS stops waking the app for it,
 * so no one else's Health data reaches this person's account.
 */
export const updateOnHealthChanges = (db: Database, update: () => void) => {
  listeners.set(db, update)
  if (healthAvailable() && isOn(db)) {
    watch(db)
    wakeForHealth().catch((error: unknown) => Sentry.captureException(error))
  }
  onClose(db, () => {
    stopWatching(db)
    listeners.delete(db)
    if (healthAvailable())
      stopWakingForHealth().catch((error: unknown) =>
        Sentry.captureException(error)
      )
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

/** Stops reading and sending, and only then says it is off; what TrainWise already has stays. */
export const turnOffAppleHealth = async (db: Database): Promise<void> => {
  await stopWakingForHealth()
  stopWatching(db)
  setOn(db, false)
}
