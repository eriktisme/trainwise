import { timeZoneOf } from '@/domain/contexts/athletes'
import { trainingLoadsBetween } from '@/domain/contexts/training'
import type { AthleteScope } from '@/domain/db/connection'
import { eraserOf } from '@/domain/db/eraser'

import { fetches, measures, readiness } from './adapters/tables'
import { postgresReadiness } from './adapters/readiness-postgres'
import * as judging from './app/readiness'
import type { Loads, StoredReadiness } from './app/readiness'
import type { WellnessDay } from './domain/wellness'
import { wellnessOf } from './queries/wellness'

export type {
  Measure,
  ProviderWellnessDay,
  Recording,
  WellnessDay,
  WellnessFetch,
  WellnessSource,
  WellnessValue,
  WellnessWindow,
} from './domain/wellness'
export type { Loads, StoredReadiness } from './app/readiness'
export { readinessLoadsWindow } from './app/readiness'
export { MEASURE_RULES, MEASURES } from './domain/wellness'
export {
  recordWellnessFrom,
  removeWellnessOfOtherAccounts,
} from './adapters/postgres'
export { hasMeasure, wellnessOf } from './queries/wellness'

/**
 * The Athlete's Readiness today, worked out again from their Wellness and
 * Form and stored when it moved, with their Wellness of the week up to it.
 * A caller that knows the time zone, or read the Activities already, passes
 * them; otherwise they are read here.
 */
export const readinessToday = async (
  athlete: AthleteScope,
  {
    now,
    timeZone,
    loads,
  }: {
    readonly now: Date
    readonly timeZone?: string | null
    readonly loads?: Loads
  }
): Promise<{ stored: StoredReadiness; week: WellnessDay[] }> =>
  judging.readinessToday(
    {
      store: postgresReadiness(athlete),
      wellnessOf: (from, to) => wellnessOf(athlete, { from, to }),
      loadsBetween: (from, until) => trainingLoadsBetween(athlete, from, until),
    },
    {
      now,
      timeZone:
        timeZone === undefined
          ? ((await timeZoneOf(athlete)) ?? null)
          : timeZone,
      loads,
    }
  )

/** Deletes every day of Wellness and Readiness of an Athlete whose account is erased. */
export const wellnessEraser = eraserOf(measures, fetches, readiness)
