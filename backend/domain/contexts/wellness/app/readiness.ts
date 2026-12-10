import {
  CONDITION_DAYS,
  ENGINE_VERSION,
  formBetween,
  judgeReadiness,
  type Readiness,
  type ReadinessInput,
  USUAL_RANGE_DAYS,
  type WellnessMeasure,
} from '@/domain/engine'
import { dayIn } from '@/domain/platform/time-zone'

import type { WellnessDay } from '../domain/wellness'

const DAY_MS = 86_400_000

// Postgres keeps a jsonb object's keys in its own order, so both sides are compared with theirs sorted.
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_, each: unknown) =>
    each !== null && typeof each === 'object' && !Array.isArray(each)
      ? Object.fromEntries(
          Object.entries(each).toSorted(([a], [b]) => (a < b ? -1 : 1))
        )
      : each
  )

const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10)

// The measures Readiness reads; a sleep score or quality is shown elsewhere, never judged.
const READ: ReadonlySet<string> = new Set<WellnessMeasure>([
  'sleep duration',
  'resting heart rate',
  'hrv rmssd',
  'hrv sdnn',
])

export interface StoredReadiness {
  readonly day: string
  readonly engineVersion: string
  readonly engineInput: ReadinessInput
  readonly readiness: Readiness
  readonly workedOutAt: Date
}

export interface ReadinessStore {
  readonly storedOn: (day: string) => Promise<StoredReadiness | undefined>
  readonly store: (stored: StoredReadiness) => Promise<void>
}

export interface ReadinessPorts {
  readonly store: ReadinessStore
  /** The Athlete's time zone, UTC when their phone never sent one. */
  readonly timeZone: () => Promise<string>
  readonly wellnessOf: (from: string, to: string) => Promise<WellnessDay[]>
  /** The Athlete's Activities that started from `from` up to, not including, `until`. */
  readonly activitiesBetween: (
    from: Date,
    until: Date
  ) => Promise<readonly { startedAt: Date; trainingLoad: number }[]>
}

/**
 * Today's Readiness, worked out again from what is stored now, and stored
 * only when its input or the engine version moved, so reading it again
 * changes nothing.
 */
export const readinessToday = async (
  ports: ReadinessPorts,
  now: Date
): Promise<StoredReadiness> => {
  const zone = await ports.timeZone()
  const today = dayIn(now, zone)
  const days = await ports.wellnessOf(addDays(today, -USUAL_RANGE_DAYS), today)
  // Form for each of the 43 days before today needs its own 252 days of Activities before it.
  const first = addDays(today, -USUAL_RANGE_DAYS - 1)
  const activities = await ports.activitiesBetween(
    new Date(`${addDays(first, -CONDITION_DAYS - 1)}T00:00:00Z`),
    new Date(`${addDays(today, 1)}T00:00:00Z`)
  )
  const engineInput: ReadinessInput = {
    today,
    wellness: days.flatMap(({ day, values }) =>
      values
        .filter(({ measure }) => READ.has(measure))
        .map(({ measure, value, provider, plausible }) => ({
          day,
          measure: measure as WellnessMeasure,
          value,
          provider,
          plausible,
        }))
    ),
    form: formBetween(
      activities.map(({ startedAt, trainingLoad }) => ({
        day: dayIn(startedAt, zone),
        trainingLoad,
      })),
      first,
      addDays(today, -1)
    ),
  }
  const stored = await ports.store.storedOn(today)
  if (
    stored !== undefined &&
    stored.engineVersion === ENGINE_VERSION &&
    canonical(stored.engineInput) === canonical(engineInput)
  )
    return stored
  const worked: StoredReadiness = {
    day: today,
    engineVersion: ENGINE_VERSION,
    engineInput,
    readiness: judgeReadiness(engineInput),
    workedOutAt: now,
  }
  await ports.store.store(worked)
  return worked
}
