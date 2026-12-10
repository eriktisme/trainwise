import { type Day, dayNumber, dayOf } from './days'

/*
 * Fitness, Fatigue and Form, worked out the way the app works them out on the
 * phone, in mobile/src/condition/condition.ts, so the Coach, Readiness and
 * the Athlete's screens agree.
 */

const FITNESS_DAYS = 42
const FATIGUE_DAYS = 7

/** How many days of Activities Fitness reads, long enough that what came before no longer shows. */
export const CONDITION_DAYS = 6 * FITNESS_DAYS

const share = (days: number) => 1 - Math.exp(-1 / days)
const round = (value: number) => Math.round(value * 10) / 10

export interface LoadedDay {
  readonly day: Day
  readonly trainingLoad: number
}

export interface Condition {
  readonly fitness: number
  readonly fatigue: number
  /** Fitness minus Fatigue. */
  readonly form: number
}

export interface DayOfForm {
  readonly day: Day
  /** Form at the end of the day. */
  readonly form: number
}

const conditionsUntil = (
  loads: readonly LoadedDay[],
  last: Day
): { day: number; condition: Condition }[] => {
  if (loads.length === 0) return []
  const byDay = new Map<number, number>()
  for (const { day, trainingLoad } of loads) {
    const n = dayNumber(day)
    byDay.set(n, (byDay.get(n) ?? 0) + trainingLoad)
  }
  let fitness = 0
  let fatigue = 0
  const each = []
  for (let n = Math.min(...byDay.keys()); n <= dayNumber(last); n += 1) {
    const load = byDay.get(n) ?? 0
    fitness += (load - fitness) * share(FITNESS_DAYS)
    fatigue += (load - fatigue) * share(FATIGUE_DAYS)
    each.push({
      day: n,
      condition: {
        fitness: round(fitness),
        fatigue: round(fatigue),
        form: round(fitness - fatigue),
      },
    })
  }
  return each
}

/** Fitness, Fatigue and Form at the end of `today`, from each day's Training Load; null with no Activities. */
export const conditionOn = (
  loads: readonly LoadedDay[],
  today: Day
): Condition | null => {
  const each = conditionsUntil(loads, today)
  return each.length === 0
    ? loads.length === 0
      ? null
      : { fitness: 0, fatigue: 0, form: 0 }
    : each[each.length - 1].condition
}

/** Form at the end of each day from `from` to `to`, both included, oldest first; a day before the first Activity has none. */
export const formBetween = (
  loads: readonly LoadedDay[],
  from: Day,
  to: Day
): DayOfForm[] =>
  conditionsUntil(loads, to)
    .filter(({ day }) => day >= dayNumber(from))
    .map(({ day, condition }) => ({ day: dayOf(day), form: condition.form }))
