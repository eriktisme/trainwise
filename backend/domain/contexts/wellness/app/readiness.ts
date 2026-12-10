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
import { dayIn, todayFor } from '@/domain/platform/time-zone'

import type { WellnessDay } from '../domain/wellness'

const DAY_MS = 86_400_000

/** How many days the Readiness screen shows of each part, today included. */
export const WELLNESS_WEEK_DAYS = 7

export const addDays = (day: string, days: number): string =>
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
  /** SHA-256 of the input's JSON, so a read compares it without loading the input. */
  readonly engineInputHash: string
  readonly readiness: Readiness
  readonly workedOutAt: Date
}

export interface ReadinessStore {
  readonly storedOn: (day: string) => Promise<StoredReadiness | undefined>
  readonly store: (
    stored: StoredReadiness & { readonly engineInput: ReadinessInput }
  ) => Promise<void>
}

/** The Training Load of each Activity, by when it started. */
export type Loads = readonly { startedAt: Date; trainingLoad: number }[]

export interface ReadinessPorts {
  readonly store: ReadinessStore
  readonly wellnessOf: (from: string, to: string) => Promise<WellnessDay[]>
  /** The Activities that started from `from` up to, not including, `until`. */
  readonly loadsBetween: (from: Date, until: Date) => Promise<Loads>
}

/** What today's Readiness needs of the Athlete's Activities: from this start to the end of today. */
export const readinessLoadsWindow = (
  today: string
): { from: Date; until: Date } => ({
  // Form for each of the 43 days before today needs its own 252 days before it.
  from: new Date(
    `${addDays(today, -USUAL_RANGE_DAYS - 2 - CONDITION_DAYS)}T00:00:00Z`
  ),
  until: new Date(`${addDays(today, 2)}T00:00:00Z`),
})

const sha256 = async (text: string): Promise<string> =>
  [
    ...new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    ),
  ]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')

/**
 * Today's Readiness, worked out again from what is stored now, and the
 * Wellness of the week up to it. It is stored only when its input or the
 * engine version moved, so reading it again changes nothing. Every reader
 * comes through here and so works it out afresh; nothing serves the stored
 * row as it is, so one stored by a request that read a moment before newer
 * Wellness committed is replaced by the next read, never shown.
 */
export const readinessToday = async (
  ports: ReadinessPorts,
  {
    now,
    timeZone,
    loads,
  }: {
    readonly now: Date
    /** The Athlete's time zone; with none, the day it is furthest east, as the plan counts today. */
    readonly timeZone: string | null
    /** The Activities of `readinessLoadsWindow`, when the caller read them already. */
    readonly loads?: Loads
  }
): Promise<{ stored: StoredReadiness; week: WellnessDay[] }> => {
  const today = todayFor(now, timeZone)
  const days = await ports.wellnessOf(addDays(today, -USUAL_RANGE_DAYS), today)
  const window = readinessLoadsWindow(today)
  const activities =
    loads ?? (await ports.loadsBetween(window.from, window.until))
  // An Activity counts on the day it started where the Athlete is, or in UTC without a zone.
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
        day: dayIn(startedAt, timeZone ?? 'UTC'),
        trainingLoad,
      })),
      addDays(today, -USUAL_RANGE_DAYS - 1),
      addDays(today, -1)
    ),
  }
  const week = days.filter(
    ({ day }) => day > addDays(today, -WELLNESS_WEEK_DAYS)
  )
  // Built in one fixed key order above, so the same input always gives the same JSON.
  const engineInputHash = await sha256(JSON.stringify(engineInput))
  const stored = await ports.store.storedOn(today)
  if (
    stored !== undefined &&
    stored.engineVersion === ENGINE_VERSION &&
    stored.engineInputHash === engineInputHash
  )
    return { stored, week }
  const worked = {
    day: today,
    engineVersion: ENGINE_VERSION,
    engineInputHash,
    readiness: judgeReadiness(engineInput),
    workedOutAt: now,
  }
  await ports.store.store({ ...worked, engineInput })
  return { stored: worked, week }
}
