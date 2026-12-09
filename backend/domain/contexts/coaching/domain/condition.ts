import { dayIn } from '@/domain/platform/time-zone'

/*
 * Fitness, Fatigue and Form, worked out the way the app works them out on the
 * phone, in mobile/src/condition/condition.ts, by the days of the Athlete's
 * own time zone, so the Coach and the Athlete's screens agree.
 */

const FITNESS_DAYS = 42
const FATIGUE_DAYS = 7
const DAY_MS = 86_400_000

/** How many days before today the Activities it reads go back, long enough that what came before no longer shows. */
export const CONDITION_DAYS = 6 * FITNESS_DAYS

const share = (days: number) => 1 - Math.exp(-1 / days)

export interface LoadedDay {
  /** The day, as YYYY-MM-DD. */
  readonly day: string
  readonly trainingLoad: number
}

export interface Condition {
  readonly fitness: number
  readonly fatigue: number
  /** Fitness minus Fatigue. */
  readonly form: number
}

/** Fitness, Fatigue and Form at the end of `today`, from each day's Training Load; null with no Activities. */
export const conditionOn = (
  loads: readonly LoadedDay[],
  today: string
): Condition | null => {
  if (loads.length === 0) return null
  const byDay = new Map<string, number>()
  for (const { day, trainingLoad } of loads)
    byDay.set(day, (byDay.get(day) ?? 0) + trainingLoad)
  const first = Date.parse(`${[...byDay.keys()].toSorted()[0]}T00:00:00Z`)
  const last = Date.parse(`${today}T00:00:00Z`)
  let fitness = 0
  let fatigue = 0
  for (let at = first; at <= last; at += DAY_MS) {
    const load = byDay.get(new Date(at).toISOString().slice(0, 10)) ?? 0
    fitness += (load - fitness) * share(FITNESS_DAYS)
    fatigue += (load - fatigue) * share(FATIGUE_DAYS)
  }
  const round = (value: number) => Math.round(value * 10) / 10
  return {
    fitness: round(fitness),
    fatigue: round(fatigue),
    form: round(fitness - fatigue),
  }
}

/** Condition at the end of the Athlete's today, counting each Activity on the day it started where they are. */
export const conditionAt = (
  activities: readonly { startedAt: Date; trainingLoad: number }[],
  now: Date,
  timeZone: string
): Condition | null =>
  conditionOn(
    activities.map(({ startedAt, trainingLoad }) => ({
      day: dayIn(startedAt, timeZone),
      trainingLoad,
    })),
    dayIn(now, timeZone)
  )
