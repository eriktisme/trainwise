/*
 * Fitness, Fatigue and Form, worked out on the phone from the Activities it
 * holds, so Home and Progress show them with no signal and move the moment an
 * Update brings an Activity. The model is the one Intervals.icu uses, as
 * `conditionByDay` spells out.
 */

/** Fitness follows Training Load over about six weeks, Fatigue over about one. */
export const FITNESS_DAYS = 42
export const FATIGUE_DAYS = 7

/** The share of the gap between a day's load and yesterday's value that one day closes. */
const share = (days: number) => 1 - Math.exp(-1 / days)

export interface LoadedActivity {
  readonly startedAt: Date
  /** Null when unknown, such as from an older API, until the next Update brings it. */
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
 * oldest first; empty with no Activities, and undefined while any Activity's
 * Training Load is unknown, as a guess would show the wrong numbers. Each
 * day, both move towards that day's total Training Load, Fitness by
 * 1 - e^(-1/42) of the gap and Fatigue by 1 - e^(-1/7), starting from
 * nothing before the first Activity. An Activity after `today` waits for its day.
 */
export const conditionByDay = (
  activities: readonly LoadedActivity[],
  today: Date
): Condition[] | undefined => {
  const loads = new Map<string, number>()
  let first: Date | undefined
  for (const { startedAt, trainingLoad } of activities) {
    if (trainingLoad === null) return undefined
    const day = startOfDay(startedAt)
    if (first === undefined || day < first) first = day
    loads.set(keyOf(day), (loads.get(keyOf(day)) ?? 0) + trainingLoad)
  }
  const last = startOfDay(today)
  const days: Condition[] = []
  let fitness = 0
  let fatigue = 0
  for (let day = first; day !== undefined && day <= last;) {
    const load = loads.get(keyOf(day)) ?? 0
    fitness += (load - fitness) * share(FITNESS_DAYS)
    fatigue += (load - fatigue) * share(FATIGUE_DAYS)
    days.push({ day, fitness, fatigue, form: fitness - fatigue })
    day = addDays(day, 1)
  }
  return days
}

const remembered = new WeakMap<
  readonly LoadedActivity[],
  { readonly today: number; readonly days: Condition[] | undefined }
>()

/**
 * `conditionByDay`, worked out once for each list of Activities and day, so
 * Home and Progress reading the same live query share one answer.
 */
export const conditionOf = (
  activities: readonly LoadedActivity[],
  today: Date
): Condition[] | undefined => {
  const known = remembered.get(activities)
  if (known?.today === today.getTime()) return known.days
  const days = conditionByDay(activities, today)
  remembered.set(activities, { today: today.getTime(), days })
  return days
}

/** How much one Activity's Training Load raised Fitness and Fatigue on its day. */
export const effectOf = (
  trainingLoad: number
): { readonly fitness: number; readonly fatigue: number } => ({
  fitness: trainingLoad * share(FITNESS_DAYS),
  fatigue: trainingLoad * share(FATIGUE_DAYS),
})
