import { EXERCISES, type ExerciseKey, REPS_IN_RESERVE } from './catalogue'
import type { StrengthExercise } from './changes'
import { isShorterSession } from './cues'

/** One set as done, the fields that say what was lifted. */
export interface LiftedSet {
  readonly kind: string
  readonly reps: number | null
  readonly kilograms: number | null
}

/** A strength Activity, by the day the Athlete did it. */
export interface LiftedSession {
  readonly on: string
  readonly exercises: readonly {
    readonly hevyTemplateId: string | null
    readonly sets: readonly LiftedSet[]
  }[]
}

/** After this many days without an exercise its last weight could be too heavy, our choice, so it is not shown. */
export const LAST_LIFTED_WITHIN_DAYS = 56

const DAY_MS = 24 * 60 * 60 * 1000

const at = (day: string): number => Date.parse(`${day}T00:00:00Z`)

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')

const shortDate = (day: string): string =>
  `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`

const hevyIdOf = (key: string): string | null =>
  key.startsWith('hevy:')
    ? key.slice('hevy:'.length)
    : (EXERCISES[key as ExerciseKey]?.hevyTemplateId ?? null)

// Hevy keeps a weight lifted in pounds as its kilograms to many places, so one place is plenty.
const weightOf = (kilograms: number): string =>
  `${Math.round(kilograms * 10) / 10} kg`

/**
 * What the Athlete lifted the last time they did a weighted Exercise before a
 * Workout, such as "Last time, 12 Dec: 80 kg × 6 · 6 · 5", or null. Told by
 * its Hevy ID, never by name, since two exercises can share one. A warm-up or
 * a drop set says nothing of the weight to start from.
 */
export const lastLiftedOf = (
  exercise: Pick<StrengthExercise, 'exercise' | 'weighted'>,
  sessions: readonly LiftedSession[],
  workoutDay: string
): string | null => {
  const id = hevyIdOf(exercise.exercise)
  if (!exercise.weighted || id === null) return null
  let last: { on: string; sets: { kilograms: number; reps: number }[] } | null =
    null
  for (const { on, exercises } of sessions) {
    if (
      on >= workoutDay ||
      at(workoutDay) - at(on) > LAST_LIFTED_WITHIN_DAYS * DAY_MS ||
      (last !== null && on <= last.on)
    )
      continue
    const sets = exercises
      .filter(({ hevyTemplateId }) => hevyTemplateId === id)
      .flatMap((each) => each.sets)
      .flatMap(({ kind, reps, kilograms }) =>
        (kind === 'working' || kind === 'failure') && reps && kilograms
          ? [{ reps, kilograms }]
          : []
      )
    if (sets.length > 0) last = { on, sets }
  }
  if (last === null) return null
  const lifted = last.sets
    .map(({ kilograms, reps }, index, sets) =>
      sets[index - 1]?.kilograms === kilograms
        ? String(reps)
        : `${weightOf(kilograms)} × ${reps}`
    )
    .join(' · ')
  return `Last time, ${shortDate(last.on)}: ${lifted}`
}

/** When to add weight, for a session that shows what was lifted last; not in the shorter one, which is there to do less. */
export const addWeightOf = (minutes: number): string | null =>
  isShorterSession(minutes)
    ? null
    : `If last time left more than ${REPS_IN_RESERVE} reps, add the smallest weight step.`
