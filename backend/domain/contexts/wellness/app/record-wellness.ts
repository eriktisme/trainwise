import type { RecordWellness, WellnessRefusal } from '@repo/contracts'

import { todayFor } from '@/domain/platform/time-zone'

import { isPlausible, MEASURE_RULES } from '../domain/wellness'

const REFUSALS: Readonly<Record<WellnessRefusal, string>> = {
  'wellness in the future':
    'Wellness from your phone was for a day that has not come yet, so none of it was kept. Check the date on your phone.',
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
  /** False for a value no body produces, which is kept as sent and left out of Readiness. */
  readonly plausible: boolean
}

export interface PhoneWellnessStore {
  /** Adds each value, or replaces the one kept from the same Provider, day and measure; never another Provider's. */
  readonly keep: (
    provider: RecordWellness['provider'],
    values: readonly PhoneWellnessValue[]
  ) => Promise<void>
}

export interface RecordWellnessPorts {
  readonly store: PhoneWellnessStore
  /** The Athlete's IANA time zone; null when their phone has sent none. */
  readonly timeZone: string | null
}

/**
 * Keeps the daily summaries the phone sent beside Intervals.icu's, each as
 * sent, with one no body produces marked rather than dropped, as a
 * Provider's are. A day after the Athlete's today means the phone's clock
 * or its sums are wrong, so none of the batch is kept.
 */
export const recordWellness = async (
  { store, timeZone }: RecordWellnessPorts,
  { provider, values }: RecordWellness,
  now: Date
): Promise<WellnessRecorded> => {
  const today = todayFor(now, timeZone)
  if (values.some(({ day }) => day > today))
    return {
      status: 'refused',
      reason: 'wellness in the future',
      message: REFUSALS['wellness in the future'],
    }
  await store.keep(
    provider,
    values.map(({ day, measure, value }) => ({
      day,
      measure,
      value,
      unit: MEASURE_RULES[measure].unit,
      plausible: isPlausible(measure, value),
    }))
  )
  return { status: 'accepted' }
}
