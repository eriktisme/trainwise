import {
  CategoryValueSleepAnalysis,
  clearBackgroundTypes,
  configureBackgroundTypes,
  isHealthDataAvailable,
  queryCategorySamples,
  queryQuantitySamples,
  requestAuthorization,
  subscribeToChanges,
  UpdateFrequency,
} from '@kingstinct/react-native-healthkit'
import { Platform } from 'react-native'

import type { HealthSamples } from './summaries'

const SLEEP = 'HKCategoryTypeIdentifierSleepAnalysis'
const RESTING = 'HKQuantityTypeIdentifierRestingHeartRate'
const HRV = 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN'

/** The only kinds TrainWise asks for, read only. */
const KINDS = [SLEEP, RESTING, HRV] as const

const ASLEEP = new Set<number>([
  CategoryValueSleepAnalysis.asleepUnspecified,
  CategoryValueSleepAnalysis.asleepCore,
  CategoryValueSleepAnalysis.asleepDeep,
  CategoryValueSleepAnalysis.asleepREM,
])

/** Whether this phone has Apple Health: an iPhone does, Android and some iPads do not. */
export const healthAvailable = (): boolean =>
  Platform.OS === 'ios' && isHealthDataAvailable()

/**
 * Shows iOS's own sheet asking to read the three kinds, once per kind. iOS
 * never tells an app what was refused, so this answers nothing about it.
 */
export const askForHealth = async (): Promise<void> => {
  await requestAuthorization({ toRead: KINDS })
}

/** Lets iOS wake the app when a new sample of a kind arrives, even after it was closed, as often as iOS allows. */
export const wakeForHealth = (): Promise<boolean> =>
  configureBackgroundTypes([...KINDS], UpdateFrequency.immediate)

export const stopWakingForHealth = (): Promise<boolean> =>
  clearBackgroundTypes()

/** Calls `changed` whenever Apple Health has new samples of a kind, including those that woke the app. */
export const watchHealth = (changed: () => void): (() => void) => {
  const subscriptions = KINDS.map((kind) => subscribeToChanges(kind, changed))
  return () => {
    for (const subscription of subscriptions) subscription.remove()
  }
}

/** Every sample of the three kinds from `from` until `to`, as plain values. */
export const readHealth = async (
  from: Date,
  to: Date
): Promise<HealthSamples> => {
  const filter = { date: { startDate: from, endDate: to } }
  const [sleep, resting, hrv] = await Promise.all([
    queryCategorySamples(SLEEP, { limit: 0, filter }),
    queryQuantitySamples(RESTING, { limit: 0, unit: 'count/min', filter }),
    queryQuantitySamples(HRV, { limit: 0, unit: 'ms', filter }),
  ])
  return {
    asleep: sleep
      .filter(({ value }) => ASLEEP.has(value))
      .map(({ startDate, endDate }) => ({ start: startDate, end: endDate })),
    restingHeartRate: resting.map(({ startDate, quantity }) => ({
      at: startDate,
      value: quantity,
    })),
    hrvSdnn: hrv.map(({ startDate, quantity }) => ({
      at: startDate,
      value: quantity,
    })),
  }
}
