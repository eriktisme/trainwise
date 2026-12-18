import {
  EXERCISES,
  type ExerciseKey,
  type ExercisePrescription,
  exercisesFor,
  exercisesOf,
} from './exercises'
import type { PlanInput } from './inputs'
import type { Exercise, Reason, StrengthWorkout, Workout } from './plan'
import { TEMPLATES, type WorkoutTemplate } from './templates'

/*
 * A change to the Exercises of one strength Workout, as the Coach drafts it
 * for the Athlete: only Exercises from the catalogue, and the engine, not the
 * Coach, sets each new one's sets, reps, rest and weight. The Workout keeps
 * its day, minutes and Training Load, so nothing else in its Week moves.
 */

/** Which Exercises to swap, add and take out, by their keys. */
export interface ExerciseChange {
  readonly replace: readonly {
    readonly from: string
    readonly to: string
  }[]
  readonly add: readonly string[]
  readonly remove: readonly string[]
}

export interface ExerciseChangeRefusal {
  readonly code:
    | 'not-strength'
    | 'old-exercises'
    | 'nothing-changed'
    | 'unknown-exercise'
    | 'exercise-not-in-workout'
    | 'exercise-twice'
    | 'no-exercises'
    | 'too-many-exercises'
    | 'needs-gym'
  readonly params: Readonly<Record<string, string | number>>
}

/** No strength template holds more, so a session never grows past what its minutes were planned for. */
export const MOST_EXERCISES = 6

const refused = (
  code: ExerciseChangeRefusal['code'],
  params: ExerciseChangeRefusal['params'] = {}
): { readonly refused: ExerciseChangeRefusal } => ({
  refused: { code, params },
})

const TEMPLATE_LIST: readonly WorkoutTemplate[] = Object.values(TEMPLATES)

const PRESCRIBED = TEMPLATE_LIST.flatMap(({ shape }) =>
  shape.kind === 'strength'
    ? shape.exercises.map((prescription) => ({
        prescription,
        minutes: shape.minutes,
      }))
    : []
)

/** The catalogue's strength Exercises, which a strength Workout may swap in; mobility's holds are not among them. */
export const STRENGTH_EXERCISES: readonly ExerciseKey[] = (
  Object.keys(EXERCISES) as ExerciseKey[]
).filter((key) =>
  PRESCRIBED.some(({ prescription }) => prescription.exercise === key)
)

const isKey = (key: string): key is ExerciseKey =>
  (STRENGTH_EXERCISES as readonly string[]).includes(key)

// As a template of the Workout's own minutes prescribes it, or else as the first that holds it; every Exercise is in one.
const prescriptionOf = (
  exercise: ExerciseKey,
  minutes: number
): ExercisePrescription => {
  const holding = PRESCRIBED.filter(
    ({ prescription }) => prescription.exercise === exercise
  )
  const chosen = holding.find((each) => each.minutes === minutes) ?? holding[0]
  if (chosen === undefined) throw new Error(`No template holds ${exercise}`)
  return chosen.prescription
}

/** The reason a Proposal of the change carries, naming what went and what came by their keys. */
export const exerciseChangeReason = (
  before: readonly Exercise[],
  after: readonly Exercise[]
): Reason => {
  const keys = (list: readonly Exercise[]) => list.map((each) => each.exercise)
  return {
    code: 'exercises-changed',
    params: {
      added: keys(after)
        .filter((key) => !keys(before).includes(key))
        .join(','),
      removed: keys(before)
        .filter((key) => !keys(after).includes(key))
        .join(','),
    },
  }
}

/**
 * The strength Workout with its Exercises changed, each new one prescribed
 * by the engine from the Athlete's strength history, or why it cannot be:
 * an Exercise outside the catalogue, one the Workout does not hold, one
 * twice, none left, too many, or one that needs a gym the Athlete lacks.
 */
export const withExercises = (
  input: PlanInput,
  workout: Workout,
  change: ExerciseChange
): StrengthWorkout | { readonly refused: ExerciseChangeRefusal } => {
  if (workout.kind !== 'strength') return refused('not-strength')
  const current = exercisesOf(workout)
  if (current === null) return refused('old-exercises')
  if (change.replace.length + change.add.length + change.remove.length === 0)
    return refused('nothing-changed')
  const named = [
    ...change.replace.flatMap(({ from, to }) => [from, to]),
    ...change.add,
    ...change.remove,
  ]
  const unknown = named.find((key) => !isKey(key))
  if (unknown !== undefined)
    return refused('unknown-exercise', { exercise: unknown })
  const held = current.map((each) => each.exercise)
  const missing = [
    ...change.replace.map(({ from }) => from),
    ...change.remove,
  ].find((key) => !held.includes(key))
  if (missing !== undefined)
    return refused('exercise-not-in-workout', { exercise: missing })

  const swapped = new Map(change.replace.map(({ from, to }) => [from, to]))
  const keys = [
    ...held
      .filter((key) => !change.remove.includes(key))
      .map((key) => swapped.get(key) ?? key),
    ...change.add,
  ] as ExerciseKey[]
  const twice = keys.find((key, i) => keys.indexOf(key) !== i)
  if (twice !== undefined) return refused('exercise-twice', { exercise: twice })
  const gymOnly = keys.find(
    (key) => EXERCISES[key].weighted && !input.availability.gymAccess
  )
  if (gymOnly !== undefined) return refused('needs-gym', { exercise: gymOnly })
  if (keys.length === 0) return refused('no-exercises')
  if (keys.length > MOST_EXERCISES)
    return refused('too-many-exercises', { most: MOST_EXERCISES })

  // An Exercise the Workout already holds keeps its sets and weight; only a new one is prescribed.
  const kept = new Map(current.map((each) => [each.exercise, each]))
  const exercises = keys.map(
    (key) =>
      kept.get(key) ??
      exercisesFor(
        [prescriptionOf(key, workout.minutes)],
        input.strengthHistory ?? []
      )[0]!
  )
  return { ...workout, exercises }
}
