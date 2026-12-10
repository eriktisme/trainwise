import { timeZoneOf } from '@/domain/contexts/athletes'
import { activitiesStartedBetween } from '@/domain/contexts/training'
import type { AthleteScope } from '@/domain/db/connection'
import { eraserOf } from '@/domain/db/eraser'

import { fetches, measures, readiness } from './adapters/tables'
import { postgresReadiness } from './adapters/readiness-postgres'
import * as judging from './app/readiness'
import type { StoredReadiness } from './app/readiness'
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
export type { StoredReadiness } from './app/readiness'
export { MEASURE_RULES, MEASURES } from './domain/wellness'
export {
  recordWellnessFrom,
  removeWellnessOfOtherAccounts,
} from './adapters/postgres'
export { hasMeasure, wellnessOf, wellnessWeekOf } from './queries/wellness'

/**
 * The Athlete's Readiness today, in the time zone their phone last sent,
 * worked out again from their Wellness and Form, and stored when it moved.
 */
export const readinessToday = (
  athlete: AthleteScope,
  now: Date
): Promise<StoredReadiness> =>
  judging.readinessToday(
    {
      store: postgresReadiness(athlete),
      timeZone: async () => (await timeZoneOf(athlete)) ?? 'UTC',
      wellnessOf: (from, to) => wellnessOf(athlete, { from, to }),
      activitiesBetween: (from, until) =>
        activitiesStartedBetween(athlete, from, until),
    },
    now
  )

/** Deletes every day of Wellness and Readiness of an Athlete whose account is erased. */
export const wellnessEraser = eraserOf(measures, fetches, readiness)
