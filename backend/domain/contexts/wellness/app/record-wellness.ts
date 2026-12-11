import {
  type RecordWellness,
  WELLNESS_BATCH_LIMIT,
  type WellnessRefusal,
} from '@repo/contracts'

import { isPlausible, MEASURE_RULES } from '../domain/wellness'

const REFUSALS: Readonly<Record<WellnessRefusal, string>> = {
  'too much wellness': `Wellness arrives at most ${WELLNESS_BATCH_LIMIT} values at a time, so none of these were kept.`,
  'implausible wellness':
    'A value from your phone is one no body produces, so none of these were kept.',
}

export type WellnessRecorded =
  | { readonly status: 'accepted' }
  | {
      readonly status: 'refused'
      readonly reason: WellnessRefusal
      readonly message: string
    }

/** One day's value of one measure from the phone, as it is kept. */
export interface PhoneWellnessValue {
  readonly day: string
  readonly measure: RecordWellness['values'][number]['measure']
  readonly value: number
  readonly unit: string
}

export interface PhoneWellnessStore {
  /** Adds each value, or replaces the one kept from the same Provider, day and measure; never another Provider's. */
  readonly keep: (
    provider: RecordWellness['provider'],
    values: readonly PhoneWellnessValue[]
  ) => Promise<void>
}

const refusal = (reason: WellnessRefusal): WellnessRecorded => ({
  status: 'refused',
  reason,
  message: REFUSALS[reason],
})

/**
 * Keeps the daily summaries the phone sent beside Intervals.icu's. Unlike a
 * Provider's answer, which is kept as sent and marked, the phone worked
 * these out itself, so one no body produces means the batch is wrong and
 * none of it is kept.
 */
export const recordWellness = async (
  store: PhoneWellnessStore,
  { provider, values }: RecordWellness
): Promise<WellnessRecorded> => {
  if (values.length > WELLNESS_BATCH_LIMIT) return refusal('too much wellness')
  if (values.some(({ measure, value }) => !isPlausible(measure, value)))
    return refusal('implausible wellness')
  await store.keep(
    provider,
    values.map(({ day, measure, value }) => ({
      day,
      measure,
      value,
      unit: MEASURE_RULES[measure].unit,
    }))
  )
  return { status: 'accepted' }
}
