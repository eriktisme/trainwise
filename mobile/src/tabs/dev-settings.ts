import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { devSettings } from '@/db/schema'

import { isTabOn } from './tabs'

const DEV_SETTINGS_ID = 1

const readCoachSwitch = (db: Database): boolean =>
  db.select().from(devSettings).get()?.coachTab ?? false

const TABLES = [devSettings]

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
