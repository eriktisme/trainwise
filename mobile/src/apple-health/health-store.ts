import {
  CategoryValueSleepAnalysis,
  clearBackgroundTypes,
  configureBackgroundTypes,
  isHealthDataAvailable,
  isProtectedDataAvailableAsync,
  queryCategorySamples,
  queryQuantitySamples,
  requestAuthorization,
  subscribeToChanges,
  UpdateFrequency,
} from '@kingstinct/react-native-healthkit'
import { Platform } from 'react-native'

import type { HealthSamples, Reading } from './summaries'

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

/*
 * Background delivery needs its own entitlement, which a free Apple ID's
 * Personal Team may not sign, so it is on only in a build for a paid team,
 * as app.config.ts decides from the same variable.
 */
const BACKGROUND_DELIVERY =
  process.env.EXPO_PUBLIC_HEALTH_BACKGROUND_DELIVERY === '1'

/** Lets iOS wake the app when a new sample of a kind arrives, even after it was closed, in a build that may. */
export const wakeForHealth = async (): Promise<void> => {
  if (BACKGROUND_DELIVERY)
    await configureBackgroundTypes([...KINDS], UpdateFrequency.immediate)
}

/** Stops iOS waking the app for Apple Health, which it would otherwise go on doing after sign-out. */
export const stopWakingForHealth = async (): Promise<void> => {
  if (BACKGROUND_DELIVERY) await clearBackgroundTypes()
}

/** Whether Apple Health can be read now: iOS seals it while the phone is locked. */
export const healthReadable = (): Promise<boolean> =>
  isProtectedDataAvailableAsync()

/** Whether a failed read only met Apple Health sealed, as on a locked phone, which the next read gets past. */
export const sealed = async (error: unknown): Promise<boolean> =>
  (error instanceof Error && /inaccessible/i.test(error.message)) ||
  !(await isProtectedDataAvailableAsync())

/** Calls `changed` whenever Apple Health has new samples of a kind, including those that woke the app. */
export const watchHealth = (changed: () => void): (() => void) => {
  const subscriptions = KINDS.map((kind) => subscribeToChanges(kind, changed))
  return () => {
    for (const subscription of subscriptions) subscription.remove()
  }
}

// Where a sample was recorded, which Apple Health keeps for most watches' samples.
const zoneOf = (metadata: unknown): string | undefined => {
  const zone = (metadata as { readonly HKTimeZone?: unknown } | undefined)
    ?.HKTimeZone
  return typeof zone === 'string' ? zone : undefined
}

const readingOf = (sample: {
  readonly startDate: Date
  readonly quantity: number
  readonly metadata: unknown
}): Reading => ({
  at: sample.startDate,
  value: sample.quantity,
  timeZone: zoneOf(sample.metadata),
})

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
      .map((sample) => ({
        start: sample.startDate,
        end: sample.endDate,
        source: sample.sourceRevision.source.bundleIdentifier,
        watch:
          sample.device?.model === 'Watch' ||
          (sample.sourceRevision.productType?.startsWith('Watch') ?? false),
        timeZone: zoneOf(sample.metadata),
      })),
    restingHeartRate: resting.map(readingOf),
    hrvSdnn: hrv.map(readingOf),
  }
}
