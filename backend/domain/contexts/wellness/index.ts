import { eraserOf } from '@/domain/db/eraser'

import { fetches, measures } from './adapters/tables'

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
export { MEASURE_RULES, MEASURES } from './domain/wellness'
export {
  recordWellnessFrom,
  removeWellnessOfOtherAccounts,
} from './adapters/postgres'
export { hasMeasure, wellnessOf } from './queries/wellness'

/** Deletes every day of Wellness of an Athlete whose account is erased. */
export const wellnessEraser = eraserOf(measures, fetches)
