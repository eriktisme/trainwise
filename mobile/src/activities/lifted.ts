import type { ActivityExercise, ActivitySet } from '@repo/contracts'

/** One exercise as done: its working sets on one line, and its warm-up, if any, on the next. */
export interface LiftedRow {
  readonly key: string
  readonly name: string
  /** "80 kg × 5 · 5 · 5"; empty when only warm-ups were recorded. */
  readonly sets: string
  /** "Warm-up 40 kg × 10", or null without one. */
  readonly warmUp: string | null
}

export interface Lifted {
  /** "5 exercises · 15 working sets". */
  readonly summary: string
  readonly rows: readonly LiftedRow[]
}

const NBSP = '\u00a0'

// Hevy keeps a weight lifted in pounds as its kilograms to many places, so one place is plenty.
const kilograms = (value: number): string =>
  `${Math.round(value * 10) / 10}${NBSP}kg`

const seconds = (value: number): string => {
  const whole = Math.round(value)
  if (whole < 60) return `${whole}${NBSP}s`
  const rest = whole % 60
  return rest === 0
    ? `${whole / 60}${NBSP}min`
    : `${Math.floor(whole / 60)}:${String(rest).padStart(2, '0')}`
}

const meters = (value: number): string => `${Math.round(value)}${NBSP}m`

// What one set came to without its weight: reps, else time, else distance.
const amountOf = (set: ActivitySet): string | null =>
  set.reps !== null
    ? String(set.reps)
    : set.seconds !== null
      ? seconds(set.seconds)
      : set.meters !== null
        ? meters(set.meters)
        : null

// Sets in a row at the same weight share it once, as "80 kg × 5 · 5 · 4".
const setsLine = (sets: readonly ActivitySet[]): string => {
  const groups: { weight: number | null; amounts: string[] }[] = []
  for (const set of sets) {
    const amount = amountOf(set)
    if (amount === null && set.kilograms === null) continue
    const last = groups.at(-1)
    if (last !== undefined && last.weight === set.kilograms)
      last.amounts.push(amount ?? '–')
    else groups.push({ weight: set.kilograms, amounts: [amount ?? '–'] })
  }
  const line = groups
    .map(({ weight, amounts }) =>
      weight === null
        ? amounts.join(' · ')
        : `${kilograms(weight)} × ${amounts.join(' · ')}`
    )
    .join(' · ')
  // Bodyweight reps alone would be bare numbers.
  return groups.every(({ weight }) => weight === null) &&
    sets.some((set) => set.reps !== null)
    ? `${line} reps`
    : line
}

const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`

/** A strength Activity's exercises as the Athlete did them, in order, with a line that counts them. */
export const liftedOf = (exercises: readonly ActivityExercise[]): Lifted => {
  const rows = exercises.map((exercise, index): LiftedRow => {
    const warmUps = exercise.sets.filter((set) => set.kind === 'warm-up')
    const working = exercise.sets.filter((set) => set.kind !== 'warm-up')
    const warmLine = setsLine(warmUps)
    return {
      key: `${index}-${exercise.name}`,
      name: exercise.name,
      sets: setsLine(working),
      warmUp:
        warmLine === ''
          ? null
          : `${warmUps.length === 1 ? 'Warm-up' : 'Warm-ups'} ${warmLine}`,
    }
  })
  const working = exercises
    .flatMap((exercise) => exercise.sets)
    .filter((set) => set.kind !== 'warm-up').length
  return {
    summary: `${plural(exercises.length, 'exercise', 'exercises')} · ${plural(working, 'working set', 'working sets')}`,
    rows,
  }
}

/** How VoiceOver reads one exercise, with "times" for the "×". */
export const spokenLifted = (row: LiftedRow): string =>
  [row.name, row.sets, row.warmUp]
    .filter((part) => part !== null && part !== '')
    .join(', ')
    .replaceAll(' × ', ' times ')
    .replaceAll(' · ', ', ')
