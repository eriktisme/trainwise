import {
  addWeightOf,
  bodyweightEffort,
  cueOf,
  lastLiftedOf,
  type LiftedSession,
} from '@repo/strength'

import { keyedWorkoutsOf } from '@/domain/contexts/planning'
import type {
  ActivityExercise,
  ActivitySet,
  ActivitySetKind,
  ProviderActivity,
} from '@/domain/contexts/training'
import {
  type Exercise,
  exercisesOf,
  loadOf,
  type SeasonPlan,
  STRENGTH_FACTOR,
  strengthExerciseOf,
  type StrengthWorkout,
} from '@/domain/engine'
import { canonical } from '@/domain/platform/canonical'
import { dayIn } from '@/domain/platform/time-zone'

import { type Delivery, type DeliveryWindow, TITLES } from './delivery'

/** The routine folder in the Athlete's Hevy account that holds TrainWise's routines. */
export const HEVY_FOLDER = 'TrainWise'

/** How many routines TrainWise keeps there: a free Hevy account holds 4, so the Athlete keeps room for two of their own. */
export const HEVY_SLOTS = 2

/** One set of a routine's exercise, as Hevy's routine endpoints take it. */
export interface HevySet {
  readonly type: 'normal'
  readonly weight_kg: number | null
  readonly reps: number | null
  readonly duration_seconds: number | null
}

export interface HevyExercise {
  readonly exercise_template_id: string
  readonly superset_id: null
  readonly rest_seconds: number
  readonly notes: string | null
  readonly sets: readonly HevySet[]
}

/** A routine as Hevy's `PUT /v1/routines/{id}` takes it, apart from its folder, which never changes. */
export interface HevyRoutine {
  readonly title: string
  readonly notes: string
  readonly exercises: readonly HevyExercise[]
}

/** A routine TrainWise keeps in the folder, by its place there, and what it last sent to it. */
export interface HevySlot {
  readonly slot: number
  readonly routineId: string
  readonly folderId: number
  /** The routine last sent, as canonical JSON, or null when not known, such as one found again in the folder. */
  readonly content: string | null
}

/** A routine kept, but with no session in it, so nothing stale waits in the gym. */
export const RESTING_ROUTINE: HevyRoutine = {
  title: 'TrainWise: nothing planned',
  notes: 'TrainWise puts your next strength session here once one is planned.',
  exercises: [],
}

/** What each routine becomes once the Athlete disconnects Hevy or erases their account. */
export const LEFT_ROUTINE: HevyRoutine = {
  title: 'TrainWise: disconnected',
  notes:
    'TrainWise no longer keeps this routine up to date, so you can delete it.',
  exercises: [],
}

const dayFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' })

const shortDay = dayFormat({ weekday: 'short', day: 'numeric', month: 'short' })
const longDay = dayFormat({ weekday: 'long', day: 'numeric', month: 'long' })

const midnight = (date: string) => new Date(`${date}T00:00:00Z`)

const effortNote = ({ exercise, sets, weight }: Exercise): string | null => {
  if (weight?.kind === 'kilograms') return null
  if (weight?.kind === 'reps-in-reserve')
    return `Pick a weight that leaves ${weight.reps} reps in reserve.`
  const effort = bodyweightEffort(exercise, sets[0]?.reps ?? null)
  return effort === null
    ? null
    : `${effort.charAt(0).toUpperCase()}${effort.slice(1)}.`
}

const exerciseNotes = (
  exercise: Exercise,
  { date, minutes }: StrengthWorkout,
  lifted: readonly LiftedSession[]
): string | null => {
  const last =
    exercise.weight?.kind === 'kilograms'
      ? null
      : lastLiftedOf(strengthExerciseOf(exercise), lifted, date)
  return (
    [
      // Hevy has no field for it.
      exercise.eachSide ? 'Each side.' : null,
      effortNote(exercise),
      last === null ? null : `${last}.`,
      last === null ? null : addWeightOf(minutes),
      cueOf(strengthExerciseOf(exercise), minutes),
    ]
      .filter((note) => note !== null)
      .join(' ') || null
  )
}

const exerciseOf = (
  exercise: Exercise & { readonly hevyTemplateId: string },
  workout: StrengthWorkout,
  lifted: readonly LiftedSession[]
): HevyExercise => ({
  exercise_template_id: exercise.hevyTemplateId,
  superset_id: null,
  rest_seconds: exercise.restSeconds,
  notes: exerciseNotes(exercise, workout, lifted),
  sets: exercise.sets.map((set) => ({
    type: 'normal',
    weight_kg:
      exercise.weight?.kind === 'kilograms' ? exercise.weight.kilograms : null,
    reps: set.reps,
    duration_seconds: set.seconds,
  })),
})

/** A strength Workout as a Hevy routine: routines have no date, so its title starts with its day, and its notes say what the Athlete lifted before. */
export const routineOf = (
  workout: StrengthWorkout,
  lifted: readonly LiftedSession[] = []
): HevyRoutine => {
  const exercises = exercisesOf(workout)
  const day = longDay.format(midnight(workout.date))
  return {
    title: `${shortDay.format(midnight(workout.date))} · ${TITLES[workout.template]}`,
    notes:
      exercises === null
        ? // Planned before Workouts listed their exercises as data, so its text is all there is.
          `Planned by TrainWise for ${day}: ${workout.exercises.map(String).join(', ')}.`
        : `Planned by TrainWise for ${day}, about ${workout.minutes} minutes.`,
    exercises: (exercises ?? []).flatMap((exercise) =>
      // Every strength Exercise has a Hevy ID; only mobility's have none.
      exercise.hevyTemplateId === null
        ? []
        : [
            exerciseOf(
              { ...exercise, hevyTemplateId: exercise.hevyTemplateId },
              workout,
              lifted
            ),
          ]
    ),
  }
}

/** The routine a strength Workout should be, by the Workout's key. */
export interface WantedRoutine {
  readonly key: string
  readonly date: string
  readonly routine: HevyRoutine
  readonly content: string
}

/** The next strength Workouts from the window's first day, one per routine TrainWise keeps, soonest first. */
export const wantedRoutines = (
  plan: SeasonPlan,
  window: Pick<DeliveryWindow, 'from'>,
  lifted: readonly LiftedSession[]
): WantedRoutine[] =>
  keyedWorkoutsOf(plan)
    .flatMap(({ key, workout }) =>
      workout.kind === 'strength' && workout.date >= window.from
        ? [{ key, workout }]
        : []
    )
    .toSorted((a, b) => (a.key < b.key ? -1 : 1))
    .slice(0, HEVY_SLOTS)
    .map(({ key, workout }) => {
      const routine = routineOf(workout, lifted)
      return { key, date: workout.date, routine, content: canonical(routine) }
    })

/** A routine to send to its slot, and the Workout it carries, if any. */
export interface SlotChange {
  readonly slot: number
  readonly routine: HevyRoutine
  readonly content: string
  readonly wanted: WantedRoutine | undefined
}

const withoutCues = (content: string): string => {
  const routine = JSON.parse(content) as HevyRoutine
  return canonical({
    ...routine,
    exercises: routine.exercises.map((exercise) => ({
      ...exercise,
      notes: null,
    })),
  })
}

/*
 * Whether a slot already holds a routine, its cues apart: sending it again
 * for new wording alone would undo what the Athlete changed on it in Hevy.
 */
const holds = (stored: HevySlot | undefined, content: string): boolean =>
  typeof stored?.content === 'string' &&
  (stored.content === content ||
    withoutCues(stored.content) === withoutCues(content))

/**
 * The slots whose routine must be sent: a Workout not yet in its slot, or
 * whose Delivery never arrived, and a slot left over, which rests. A slot
 * TrainWise never made a routine for stays unmade until a Workout needs it,
 * so it never takes one of the Athlete's routines for nothing.
 */
export const slotChanges = (
  wanted: readonly WantedRoutine[],
  slots: readonly HevySlot[],
  deliveries: readonly Delivery[]
): SlotChange[] =>
  Array.from({ length: HEVY_SLOTS }, (_, slot) => slot).flatMap(
    (slot): SlotChange[] => {
      const want = wanted[slot]
      const stored = slots.find((each) => each.slot === slot)
      if (want === undefined && stored === undefined) return []
      const routine = want?.routine ?? RESTING_ROUTINE
      const content = want?.content ?? canonical(RESTING_ROUTINE)
      const arrived =
        want === undefined ||
        deliveries.find(({ key }) => key === want.key)?.status === 'sent'
      return holds(stored, content) && arrived
        ? []
        : [{ slot, routine, content, wanted: want }]
    }
  )

/** A workout as Hevy's workout events carry it, the fields TrainWise keeps. */
export interface HevyWorkout {
  readonly id: string
  readonly title: string | null
  readonly start_time: string | null
  readonly end_time: string | null
  readonly exercises: readonly HevyWorkoutExercise[]
}

/** One exercise of a finished workout, as Hevy's workout events carry it; a field Hevy left out is null. */
export interface HevyWorkoutExercise {
  readonly title: string | null
  readonly exercise_template_id: string | null
  readonly sets: readonly HevyWorkoutSet[]
}

/** One set of a finished workout's exercise. Hevy names its kind `warmup`, `normal`, `failure` or `dropset`. */
export interface HevyWorkoutSet {
  readonly type: string | null
  readonly weight_kg: number | null
  readonly reps: number | null
  readonly duration_seconds: number | null
  readonly distance_meters: number | null
}

/** One of Hevy's workout events: a workout logged or changed, or deleted. */
export type HevyWorkoutEvent =
  | { readonly type: 'updated'; readonly workout: HevyWorkout }
  | { readonly type: 'deleted'; readonly id: string }

const MOST_NAME_LENGTH = 200

// As many as the API sends the phone, far past any real session.
const MOST_EXERCISES = 50
const MOST_SETS = 100

const SET_KINDS: Readonly<Record<string, ActivitySetKind>> = {
  warmup: 'warm-up',
  normal: 'working',
  failure: 'failure',
  dropset: 'drop',
}

// A measure Hevy left out, or one no person could have done, is not recorded.
const measure = (value: number | null): number | null =>
  value === null || !Number.isFinite(value) || value < 0 ? null : value

const setOf = (set: HevyWorkoutSet): ActivitySet => {
  const reps = measure(set.reps)
  return {
    // A kind Hevy adds later counts as a working set.
    kind: SET_KINDS[set.type ?? ''] ?? 'working',
    reps: reps === null ? null : Math.round(reps),
    kilograms: measure(set.weight_kg),
    seconds: measure(set.duration_seconds),
    meters: measure(set.distance_meters),
  }
}

/** A finished Hevy workout's exercises, in the order done, as an Activity keeps them. */
export const exercisesFromHevy = (
  exercises: readonly HevyWorkoutExercise[]
): ActivityExercise[] =>
  exercises.slice(0, MOST_EXERCISES).map((exercise) => ({
    name: exercise.title?.trim().slice(0, MOST_NAME_LENGTH) || 'Exercise',
    hevyTemplateId: exercise.exercise_template_id,
    sets: exercise.sets.slice(0, MOST_SETS).map(setOf),
  }))

/**
 * A finished Hevy workout as a strength Activity. Hevy measures no effort a
 * Training Load could come from, so it gets the load the Training Engine
 * plans for strength of the same length. Hevy gives times in UTC, so its day
 * is worked out in the Athlete's own zone, once their phone has sent one.
 */
export const activityFromHevy = (
  workout: HevyWorkout,
  timeZone: string | null
): ProviderActivity | undefined => {
  const start = Date.parse(workout.start_time ?? '')
  const end = Date.parse(workout.end_time ?? '')
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
    return undefined
  const seconds = Math.round((end - start) / 1000)
  const startedAt = new Date(start)
  return {
    providerActivityId: workout.id,
    sport: 'strength',
    name: workout.title?.trim().slice(0, MOST_NAME_LENGTH) || 'Strength',
    startedAt,
    durationSeconds: seconds,
    distanceMeters: null,
    averageHeartRate: null,
    averagePower: null,
    trainingLoad: Math.round(loadOf(seconds / 60, STRENGTH_FACTOR)),
    startedOn: timeZone === null ? null : dayIn(startedAt, timeZone),
    intervals: null,
    exercises: exercisesFromHevy(workout.exercises),
  }
}

/** What Hevy's events since a time come to: the Activities to store, newest change of each, and the workouts gone. */
export const changesFromHevy = (
  events: readonly HevyWorkoutEvent[],
  timeZone: string | null
): { store: ProviderActivity[]; remove: string[] } => {
  const seen = new Set<string>()
  const store: ProviderActivity[] = []
  const remove: string[] = []
  // Newest first, so the first event about a workout is what it is now.
  for (const event of events) {
    const id = event.type === 'updated' ? event.workout.id : event.id
    if (seen.has(id)) continue
    seen.add(id)
    const activity =
      event.type === 'updated'
        ? activityFromHevy(event.workout, timeZone)
        : undefined
    if (activity === undefined) remove.push(id)
    else store.push(activity)
  }
  return { store, remove }
}
