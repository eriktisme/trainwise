import { getClerkInstance } from '@clerk/expo'
import * as Sentry from '@sentry/react-native'
import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite'
import { migrate } from 'drizzle-orm/expo-sqlite/migrator'
import {
  deleteDatabaseSync,
  openDatabaseSync,
  type SQLiteDatabase,
} from 'expo-sqlite'

import { phoneDatabases } from './databases'
import migrations from './migrations/migrations'

export type Database = ExpoSQLiteDatabase & {
  readonly $client: SQLiteDatabase
}

const databases = phoneDatabases(
  (name) => {
    const db = drizzle(openDatabaseSync(name, { enableChangeListener: true }))
    return {
      db,
      ready: migrate(db, migrations).catch((error: unknown) => {
        Sentry.captureException(error)
        throw error
      }),
      close: () => {
        try {
          db.$client.closeSync()
        } catch (error) {
          Sentry.captureException(error)
        }
      },
    }
  },
  deleteDatabaseSync,
  (error) => Sentry.captureException(error)
)

/**
 * The signed-in person's database on this phone, opened once and brought up
 * to date with this build's tables; `onReady` runs once it is. It closes,
 * but stays on the phone, once they sign out or someone else signs in.
 */
export const phoneDatabase = (
  userId: string,
  onReady: (db: Database) => void
): Promise<Database> =>
  databases.open(userId, (db) => {
    const stopListening = getClerkInstance().addListener(({ user }) => {
      // Undefined while Clerk loads; null once signed out.
      if (user !== undefined && user?.id !== userId) databases.close(userId)
    })
    databases.onClose(db, stopListening)
    onReady(db)
  })

/** Runs `stop` when the database closes, for work tied to it such as sending. */
export const onClose = (db: Database, stop: () => void): void =>
  databases.onClose(db, stop)

/** Stops syncing the person's database while their account is being erased, keeping it open for the screens showing it. */
export const pauseSyncing = (userId: string): void => databases.pause(userId)

/** The person's database, if erasing stopped its syncing, so keeping the account can start it again. */
export const pausedDatabase = (userId: string): Database | undefined =>
  databases.resume(userId)

/** Closes the person's database and deletes its file from the phone, once their account is erased. */
export const forgetPhoneDatabase = (userId: string): void =>
  databases.forget(userId)
