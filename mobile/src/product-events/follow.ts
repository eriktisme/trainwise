import * as Sentry from '@sentry/react-native'
import Storage from 'expo-sqlite/kv-store'
import { AppState } from 'react-native'

import { type Database, onClose } from '@/db/database'
import { flags } from '@/flags/use-flag'
import { todayOf } from '@/home/today'
import { dayOf } from '@/plan/days'
import { readSeasonPlans } from '@/plan/rows'
import { readImportProgress } from '@/update/update'

import { readConfirmedAppUse, readConsents } from '@/consents/rows'

import { beginEvents, endEvents, posthog, sendsEvents, tell } from './posthog'

// The day the app last told of opening on a day with a Workout, so it tells once a day.
const OPENED_ON = 'product events opened on'
// When the Import last told of began, so each is told once.
const IMPORT_TOLD = 'product events import told'

// An Import that finished longer ago, such as one a new phone first hears of, is not news.
const IMPORT_NEWS_MS = 24 * 60 * 60 * 1000

const hasWorkoutOn = (db: Database, day: string): boolean => {
  const { current } = readSeasonPlans(db)
  return (
    current !== undefined &&
    todayOf(current, [], day, { done: new Set(), missed: new Map() }).kind ===
      'training'
  )
}

const tellOfOpening = async (db: Database): Promise<void> => {
  const today = dayOf(new Date())
  if (Storage.getItemSync(OPENED_ON) === today || !hasWorkoutOn(db, today))
    return
  if (!(await sendsEvents()) || Storage.getItemSync(OPENED_ON) === today) return
  Storage.setItemSync(OPENED_ON, today)
  tell('opened_on_workout_day')
}

const tellOfImport = async (db: Database): Promise<void> => {
  const progress = readImportProgress(db)
  if (
    progress?.status !== 'done' ||
    progress.finishedAt === null ||
    Date.now() - progress.finishedAt.getTime() > IMPORT_NEWS_MS
  )
    return
  const began = String(progress.startedAt.getTime())
  if (Storage.getItemSync(IMPORT_TOLD) === began) return
  if (!(await sendsEvents()) || Storage.getItemSync(IMPORT_TOLD) === began)
    return
  Storage.setItemSync(IMPORT_TOLD, began)
  tell('import_finished')
}

const report = (error: unknown) => Sentry.captureException(error)

/**
 * Sends the signed-in person's product events while their database is open,
 * once they allowed it, and opening the app on a day with a Workout; closing
 * it, on signing out or deleting the account, stops them and forgets who
 * they were.
 */
export const followProductEvents = (db: Database, userId: string): void => {
  beginEvents(userId, () => ({
    allowed: readConsents(db).appUse === true,
    confirmed: readConfirmedAppUse(db),
  }))
  tellOfOpening(db).catch(report)
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') tellOfOpening(db).catch(report)
  })
  onClose(db, () => {
    subscription.remove()
    endEvents()
    flags.forget()
  })
}

/** After an Update that worked: the flags as PostHog has them now, and an Import it brought to an end. */
export const afterUpdate = (db: Database): void => {
  posthog?.reloadFeatureFlags()
  tellOfImport(db).catch(report)
}
