import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { devSettings } from '@/db/schema'

import { isPieceOn, isTabOn } from './tabs'

const DEV_SETTINGS_ID = 1

const readCoachSwitch = (db: Database): boolean =>
  db.select().from(devSettings).get()?.coachTab ?? false

const TABLES = [devSettings]

/** Whether the Coach tab shows on this phone, read once, for work outside a screen such as a Notification. */
export const coachTabOn = (db: Database): boolean =>
  isTabOn('coach', { development: __DEV__, coachSwitch: readCoachSwitch(db) })

/** Whether the Coach tab shows on this phone: by its Stage, or by a development build's switch. */
export const useCoachTabOn = (): boolean =>
  isTabOn('coach', {
    development: __DEV__,
    coachSwitch: useLiveQuery(readCoachSwitch, TABLES),
  })

/** The development build's switch for the Coach tab, read live. */
export const useCoachSwitch = (): boolean =>
  useLiveQuery(readCoachSwitch, TABLES)

export const setCoachSwitch = (db: Database, on: boolean): void => {
  db.insert(devSettings)
    .values({ id: DEV_SETTINGS_ID, coachTab: on })
    .onConflictDoUpdate({ target: devSettings.id, set: { coachTab: on } })
    .run()
}

const readReadinessSwitch = (db: Database): boolean =>
  db.select().from(devSettings).get()?.readiness ?? false

/** Whether Readiness shows on this phone, read once, for work outside a screen such as a Notification. */
export const readinessOn = (db: Database): boolean =>
  isPieceOn('readiness', {
    development: __DEV__,
    devSwitch: readReadinessSwitch(db),
  })

/** Whether Readiness shows on this phone: by its Stage, or by a development build's switch. */
export const useReadinessOn = (): boolean =>
  isPieceOn('readiness', {
    development: __DEV__,
    devSwitch: useLiveQuery(readReadinessSwitch, TABLES),
  })

/** The development build's switch for Readiness, read live. */
export const useReadinessSwitch = (): boolean =>
  useLiveQuery(readReadinessSwitch, TABLES)

export const setReadinessSwitch = (db: Database, on: boolean): void => {
  db.insert(devSettings)
    .values({ id: DEV_SETTINGS_ID, coachTab: false, readiness: on })
    .onConflictDoUpdate({ target: devSettings.id, set: { readiness: on } })
    .run()
}
