import * as Sentry from '@sentry/react-native'
import * as BackgroundTask from 'expo-background-task'
import * as TaskManager from 'expo-task-manager'

import { type Database, onClose } from '@/db/database'

import { updateNow } from './background'

const TASK = 'trainwise-update'

// The system asks for no more often than this; iOS decides for itself when, often overnight.
const EVERY_MINUTES = 60

// Long enough for a woken app to sign in and open its database, well inside the time the system gives.
const OPEN_WITHIN_MS = 20_000

let current: Database | undefined
const waiting = new Set<(db: Database) => void>()

const opened = (): Promise<Database | undefined> =>
  current !== undefined
    ? Promise.resolve(current)
    : new Promise((resolve) => {
        const done = (db: Database | undefined) => {
          waiting.delete(done)
          clearTimeout(timer)
          resolve(db)
        }
        const timer = setTimeout(() => done(undefined), OPEN_WITHIN_MS)
        waiting.add(done)
      })

// At the top level, so a launch the system makes for the task finds it defined.
TaskManager.defineTask(TASK, async () => {
  const db = await opened()
  // Signed out: nothing to update.
  if (db === undefined) return BackgroundTask.BackgroundTaskResult.Success
  const outcome = await updateNow(db)
  return outcome.ok
    ? BackgroundTask.BackgroundTaskResult.Success
    : BackgroundTask.BackgroundTaskResult.Failed
})

/**
 * Lets the system wake the app to update the signed-in person's database
 * while it is closed, so a Proposal can notify, until the database closes.
 * The system chooses when, so it can be hours late.
 */
export const updateWhileClosed = (db: Database): void => {
  current = db
  for (const done of waiting) done(db)
  onClose(db, () => {
    if (current === db) current = undefined
  })
  BackgroundTask.registerTaskAsync(TASK, {
    minimumInterval: EVERY_MINUTES,
  }).catch((error: unknown) => Sentry.captureException(error))
}
