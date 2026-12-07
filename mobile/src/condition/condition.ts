/*
 * Fitness, Fatigue and Form, worked out on the phone from the Activities it
 * holds, so Home and Analytics show them with no signal. The model is the one
 * Intervals.icu uses, as the mobile README explains under Fitness and Fatigue.
 */

/** Fitness follows Training Load over about six weeks, Fatigue over about one. */
export const FITNESS_DAYS = 42
export const FATIGUE_DAYS = 7

/** The share of the gap between a day's load and yesterday's value that one day closes. */
const share = (days: number) => 1 - Math.exp(-1 / days)

export interface LoadedActivity {
  readonly startedAt: Date
  /** Null when an older API sent none; it then adds nothing. */
  readonly trainingLoad: number | null
}

/** The Athlete's condition at the end of one day. */
export interface Condition {
  /** Midnight at the start of the day, in the phone's time zone. */
  readonly day: Date
  readonly fitness: number
  readonly fatigue: number
  /** Fitness minus Fatigue. */
  readonly form: number
}

export const startOfDay = (at: Date): Date =>
  new Date(at.getFullYear(), at.getMonth(), at.getDate())

// By the calendar rather than by 24 hours, so a clock change never skips or repeats a day.
export const addDays = (day: Date, days: number): Date =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate() + days)

const keyOf = (day: Date) =>
  `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`

/**
 * Fitness, Fatigue and Form for each day from the first Activity to `today`,
 * oldest first; empty with no Activities. Each day, both move towards that
 * day's total Training Load, Fitness by 1 - e^(-1/42) of the gap and Fatigue
 * by 1 - e^(-1/7), starting from nothing before the first Activity.
 */
export const conditionByDay = (
  activities: readonly LoadedActivity[],
  today: Date
): Condition[] => {
  const loads = new Map<string, number>()
  let first: Date | undefined
  for (const { startedAt, trainingLoad } of activities) {
    const day = startOfDay(startedAt)
    if (first === undefined || day < first) first = day
    loads.set(keyOf(day), (loads.get(keyOf(day)) ?? 0) + (trainingLoad ?? 0))
  }
  const last = startOfDay(today)
  const days: Condition[] = []
  let fitness = 0
  let fatigue = 0
  for (let day = first; day !== undefined && day <= last; ) {
    const load = loads.get(keyOf(day)) ?? 0
    fitness += (load - fitness) * share(FITNESS_DAYS)
    fatigue += (load - fatigue) * share(FATIGUE_DAYS)
    days.push({ day, fitness, fatigue, form: fitness - fatigue })
    day = addDays(day, 1)
  }
  return days
}

/** How much one Activity's Training Load raised Fitness and Fatigue on its day. */
export const effectOf = (
  trainingLoad: number
): { readonly fitness: number; readonly fatigue: number } => ({
  fitness: trainingLoad * share(FITNESS_DAYS),
  fatigue: trainingLoad * share(FATIGUE_DAYS),
})
