import { getClerkInstance } from '@clerk/expo'
import * as Sentry from '@sentry/react-native'
import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite'
import { migrate } from 'drizzle-orm/expo-sqlite/migrator'
import {
  deleteDatabaseSync,
  openDatabaseSync,
  type SQLiteDatabase,
} from 'expo-sqlite'

import migrations from './migrations/migrations'
import * as schema from './schema'

export type Database = ExpoSQLiteDatabase<typeof schema> & {
  readonly $client: SQLiteDatabase
}

interface Opened {
  readonly db: Database
  readonly ready: Promise<Database>
  readonly onDelete: (() => void)[]
}

// One file per person, so someone signing in on a phone another person used never sees their data.
const fileName = (userId: string) => `trainwise-${userId}.db`

const opened = new Map<string, Opened>()

/** Closes and removes a person's database, so nothing of theirs stays on the phone once they sign out. */
const deletePhoneDatabase = (userId: string): void => {
  const entry = opened.get(userId)
  opened.delete(userId)
  try {
    entry?.onDelete.forEach((stop) => stop())
    entry?.db.$client.closeSync()
    deleteDatabaseSync(fileName(userId))
  } catch (error) {
    Sentry.captureException(error)
  }
}

const open = (userId: string, onReady: (db: Database) => void): Opened => {
  const db = drizzle(
    openDatabaseSync(fileName(userId), { enableChangeListener: true }),
    { schema }
  )
  const onDelete: (() => void)[] = []
  const ready = migrate(db, migrations).then(
    () => {
      onReady(db)
      return db
    },
    (error: unknown) => {
      Sentry.captureException(error)
      // Forgotten, so trying again migrates again rather than repeating this failure.
      opened.delete(userId)
      onDelete.forEach((stop) => stop())
      db.$client.closeSync()
      throw error
    }
  )
  return { db, ready, onDelete }
}

/**
 * The signed-in person's database on this phone, opened once and brought up
 * to date with this build's tables; `onReady` runs once it is.
 */
export const phoneDatabase = (
  userId: string,
  onReady: (db: Database) => void
): Promise<Database> => {
  const existing = opened.get(userId)
  if (existing !== undefined) return existing.ready
  const entry = open(userId, onReady)
  opened.set(userId, entry)
  entry.onDelete.push(
    getClerkInstance().addListener(({ user }) => {
      if (user === null) deletePhoneDatabase(userId)
    })
  )
  return entry.ready
}

/** Runs `stop` when the database is deleted, for work tied to it such as fetching. */
export const onDelete = (db: Database, stop: () => void): void => {
  for (const entry of opened.values())
    if (entry.db === db) entry.onDelete.push(stop)
}
