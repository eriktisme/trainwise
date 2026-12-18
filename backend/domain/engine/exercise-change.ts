import {
  catalogueKeyOf,
  closestExercise,
  EXERCISES,
  type ExerciseKey,
  type ExercisePrescription,
  exercisesFor,
  exercisesOf,
  type ListedExercise,
  listedKeyOf,
  takesWeight,
  weightFor,
} from './exercises'
import type { PlanInput } from './inputs'
import type { Exercise, Reason, StrengthWorkout, Workout } from './plan'
import { TEMPLATES, type WorkoutTemplate } from './templates'

/*
 * A change to the Exercises of one strength Workout, as the Coach drafts it
 * for the Athlete: Exercises from the catalogue or from the Athlete's
 * Exercise List in Hevy, and the engine, not the Coach, sets each new one's
 * sets, reps, rest and weight. The Workout keeps its day, minutes and
 * Training Load, so nothing else in its Week moves.
 */

/** An Exercise to bring in: a catalogue key, or one from the Exercise List. */
export type ChosenExercise = string | ListedExercise

/** Which Exercises to swap, add and take out; those to swap from or take out by the keys the Workout holds. */
export interface ExerciseChange {
  readonly replace: readonly {
    readonly from: string
    readonly to: ChosenExercise
  }[]
  readonly add: readonly ChosenExercise[]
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
    | 'no-strength-match'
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

// What a chosen Exercise becomes, before it is prescribed: its key and, for one from the Exercise List, what it is.
type Chosen =
  | { readonly key: ExerciseKey }
  | {
      readonly key: string
      readonly listed: ListedExercise
      readonly from: ExerciseKey
    }

const chosenOf = (
  chosen: ChosenExercise
): Chosen | { readonly refused: ExerciseChangeRefusal } => {
  if (typeof chosen === 'string')
    return isKey(chosen)
      ? { key: chosen }
      : refused('unknown-exercise', { exercise: chosen })
  const itself = catalogueKeyOf(chosen.hevyTemplateId)
  if (itself !== null) return { key: itself }
  const from = closestExercise(chosen)
  return from === null
    ? refused('no-strength-match', { exercise: chosen.title })
    : { key: listedKeyOf(chosen.hevyTemplateId), listed: chosen, from }
}

// Sized from its closest catalogue Exercise, held for time when that one is; never each side, which Hevy's list does not say.
const listedExerciseFor = (
  { key, listed, from }: Extract<Chosen, { listed: ListedExercise }>,
  minutes: number,
  input: PlanInput
): Exercise => {
  const { sets, set, restSeconds } = prescriptionOf(from, minutes)
  return {
    exercise: key,
    name: listed.title,
    hevyTemplateId: listed.hevyTemplateId,
    sets: Array.from({ length: sets }, () => set),
    eachSide: false,
    restSeconds,
    weight: takesWeight(listed)
      ? weightFor(key, set, input.strengthHistory ?? [])
      : null,
    sizedFrom: from,
  }
}

/** Why each Exercise from the Exercise List is sized as it is, in place of any reasons of that kind the Workout held. */
const sizedReasons = (
  reasons: readonly Reason[],
  exercises: readonly Exercise[]
): Reason[] => [
  ...reasons.filter(({ code }) => code !== 'exercise-sized-from'),
  ...exercises.flatMap((each): Reason[] =>
    each.sizedFrom === undefined
      ? []
      : [
          {
            code: 'exercise-sized-from',
            params: {
              exercise: each.exercise,
              title: each.name,
              from: each.sizedFrom,
            },
          },
        ]
  ),
]

/**
 * The strength Workout with its Exercises changed, each new one prescribed
 * by the engine from the Athlete's strength history, or why it cannot be:
 * an Exercise outside the catalogue, one from the Exercise List with no
 * catalogue Exercise close enough to size it from, one the Workout does not
 * hold, one twice, none left, too many, or one that needs a gym the Athlete
 * lacks.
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
  const incoming = new Map<ChosenExercise, Chosen>()
  for (const chosen of [...change.replace.map(({ to }) => to), ...change.add]) {
    const found = chosenOf(chosen)
    if ('refused' in found) return found
    incoming.set(chosen, found)
  }
  const unknown = [
    ...change.replace.map(({ from }) => from),
    ...change.remove,
  ].find((key) => !isKey(key) && !key.startsWith('hevy:'))
  if (unknown !== undefined)
    return refused('unknown-exercise', { exercise: unknown })
  const held = current.map((each) => each.exercise)
  const missing = [
    ...change.replace.map(({ from }) => from),
    ...change.remove,
  ].find((key) => !held.includes(key))
  if (missing !== undefined)
    return refused('exercise-not-in-workout', { exercise: missing })

  const chosenFor = (chosen: ChosenExercise): Chosen => incoming.get(chosen)!
  const swapped = new Map(
    change.replace.map(({ from, to }) => [from, chosenFor(to)])
  )
  const kept = new Map(current.map((each) => [each.exercise, each]))
  const planned: Chosen[] = [
    ...held
      .filter((key) => !change.remove.includes(key))
      .map((key) => swapped.get(key) ?? { key: key as ExerciseKey }),
    ...change.add.map(chosenFor),
  ]
  const keys = planned.map(({ key }) => key)
  const twice = keys.find((key, i) => keys.indexOf(key) !== i)
  if (twice !== undefined) return refused('exercise-twice', { exercise: twice })
  const gymOnly = planned.find((each) =>
    'listed' in each
      ? takesWeight(each.listed)
      : isKey(each.key) && EXERCISES[each.key].weighted
  )
  if (gymOnly !== undefined && !input.availability.gymAccess)
    return refused('needs-gym', {
      exercise: 'listed' in gymOnly ? gymOnly.listed.title : gymOnly.key,
    })
  if (keys.length === 0) return refused('no-exercises')
  if (keys.length > MOST_EXERCISES)
    return refused('too-many-exercises', { most: MOST_EXERCISES })

  // An Exercise the Workout already holds keeps its sets and weight; only a new one is prescribed.
  const exercises = planned.map(
    (each) =>
      kept.get(each.key) ??
      ('listed' in each
        ? listedExerciseFor(each, workout.minutes, input)
        : exercisesFor(
            [prescriptionOf(each.key as ExerciseKey, workout.minutes)],
            input.strengthHistory ?? []
          )[0]!)
  )
  return {
    ...workout,
    exercises,
    reasons: sizedReasons(workout.reasons, exercises),
  }
}
