import {
  type CheckInInput,
  checkInFor,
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
import type { CheckInStore, StoredCheckIn } from './check-ins'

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
  readonly checkIns: CheckInStore
  /** What deciding a Check-in reads of the day besides Readiness, from planning. */
  readonly checkInDay: (day: string) => Promise<Omit<CheckInInput, 'readiness'>>
}

/**
 * Why Readiness is worked out, when that may decide today's Check-in: any
 * read once the night has arrived, or the Athlete opening the app in the
 * foreground before it has.
 */
export type Deciding = 'night-arrived' | 'app-opened'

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
    deciding,
  }: {
    readonly now: Date
    /** The Athlete's time zone; with none, the day it is furthest east, as the plan counts today. */
    readonly timeZone: string | null
    /** The Activities of `readinessLoadsWindow`, when the caller read them already. */
    readonly loads?: Loads
    /** Absent for a reader that never decides a Check-in, such as the Coach. */
    readonly deciding?: Deciding
  }
): Promise<{
  stored: StoredReadiness
  week: WellnessDay[]
  checkIn: StoredCheckIn | undefined
}> => {
  const today = todayFor(now, timeZone)
  const checkIn = await ports.checkIns.on(today)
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
    // The Athlete's answers are parts of Readiness too.
    checkIn: (checkIn?.answers ?? []).map(({ question, answer }) => ({
      question,
      answer,
    })),
  }
  const week = days.filter(
    ({ day }) => day > addDays(today, -WELLNESS_WEEK_DAYS)
  )
  // Built in one fixed key order above, so the same input always gives the same JSON.
  const engineInputHash = await sha256(JSON.stringify(engineInput))
  const decided = checkIn ?? (await decideCheckIn(ports, engineInput, deciding))
  const stored = await ports.store.storedOn(today)
  if (
    stored !== undefined &&
    stored.engineVersion === ENGINE_VERSION &&
    stored.engineInputHash === engineInputHash
  )
    return { stored, week, checkIn: decided }
  const worked = {
    day: today,
    engineVersion: ENGINE_VERSION,
    engineInputHash,
    readiness: judgeReadiness(engineInput),
    workedOutAt: now,
  }
  await ports.store.store({ ...worked, engineInput })
  return { stored: worked, week, checkIn: decided }
}

/**
 * Decides today's Check-in once and keeps it, asked or not: once last
 * night's sleep is in, or when the Athlete opens the app before it is.
 * Nothing is answered yet, so the input has no answers.
 */
const decideCheckIn = async (
  ports: ReadinessPorts,
  readiness: ReadinessInput,
  deciding: Deciding | undefined
): Promise<StoredCheckIn | undefined> => {
  if (deciding === undefined) return undefined
  const slept = readiness.wellness.some(
    ({ day, measure, plausible }) =>
      day === readiness.today && measure === 'sleep duration' && plausible
  )
  // Asleep or not yet synced, a background Update must not settle the day before the night is in.
  if (deciding === 'night-arrived' && !slept) return undefined
  // Never kept with too little to judge, so the night arriving later still decides.
  if (judgeReadiness(readiness).judgement === null) return undefined
  const asked = checkInFor({
    readiness,
    ...(await ports.checkInDay(readiness.today)),
  })
  return ports.checkIns.decide({
    day: readiness.today,
    questions: asked?.questions ?? [],
    doubts: asked?.doubts ?? [],
    answers: [],
    engineVersion: ENGINE_VERSION,
  })
}
