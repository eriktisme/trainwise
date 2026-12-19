import { isStrengthKey } from './sessions'

/** The fewest and most of something, both allowed. */
export interface Bounds {
  readonly low: number
  readonly high: number
}

/** How far the Athlete may change an Exercise's sets, and the reps, or seconds of a hold, of each set. */
export interface ExerciseRange {
  readonly sets: Bounds
  /** Reps for an Exercise counted in reps, seconds for a hold. */
  readonly each: Bounds
  /** How much one step of `each` moves: one rep, or five seconds of a hold. */
  readonly step: number
}

const range = (
  sets: [number, number],
  each: [number, number],
  step = 1
): ExerciseRange => ({
  sets: { low: sets[0], high: sets[1] },
  each: { low: each[0], high: each[1] },
  step,
})

/*
 * Each strength Exercise's range, which the engine's README explains: two
 * sets keep strength, four is the most an endurance athlete recovers from
 * between sessions, and the reps stay in the band that trains what the
 * Exercise is there for, heavy for the squat and deadlift, higher for the
 * single-leg and bodyweight work.
 */
const RANGES: Readonly<Record<string, ExerciseRange>> = {
  'back-squat': range([2, 4], [4, 8]),
  'romanian-deadlift': range([2, 4], [4, 8]),
  'split-squat': range([2, 4], [6, 12]),
  'calf-raise': range([2, 4], [8, 15]),
  plank: range([2, 4], [20, 60], 5),
  'bulgarian-split-squat': range([2, 4], [6, 15]),
  'single-leg-glute-bridge': range([2, 4], [8, 15]),
  'single-leg-hip-thrust': range([2, 4], [8, 15]),
  'jump-squat': range([2, 4], [5, 10]),
  'push-up': range([2, 4], [6, 20]),
  'single-leg-calf-raise': range([2, 4], [10, 25]),
  'side-plank': range([2, 3], [20, 45], 5),
  'dumbbell-bench-press': range([2, 4], [6, 12]),
  'dumbbell-row': range([2, 4], [6, 12]),
  'dumbbell-overhead-press': range([2, 4], [6, 12]),
  'inverted-row': range([2, 4], [5, 15]),
  'pike-push-up': range([2, 4], [5, 12]),
}

/** The range of a strength Exercise, by its catalogue key or the one it was sized from; null for a mobility hold or an unknown key. */
export const rangeOf = (key: string): ExerciseRange | null =>
  isStrengthKey(key) ? (RANGES[key] ?? null) : null

/** Whether a number of sets and reps, or seconds, falls inside a range. */
export const withinRange = (
  { sets, each, step }: ExerciseRange,
  chosen: { readonly sets: number; readonly each: number }
): boolean =>
  chosen.sets >= sets.low &&
  chosen.sets <= sets.high &&
  chosen.each >= each.low &&
  chosen.each <= each.high &&
  (chosen.each - each.low) % step === 0
