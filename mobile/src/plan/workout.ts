import type { PlannedExercise, PlannedWorkout } from '@repo/contracts'
import { bodyweightEffort } from '@repo/strength'

import { formatDuration } from '@/format/format'

// What each Workout Template is called on screen; one the app does not know yet is named by its Sport and kind.
const TEMPLATE_NAMES: Readonly<Record<string, string>> = {
  'easy-run': 'Easy run',
  'long-run': 'Long run',
  'tempo-run': 'Tempo run',
  'threshold-run': 'Threshold intervals',
  'vo2max-run': 'VO2max intervals',
  'race-pace-run': 'Race-pace run',
  'endurance-ride': 'Endurance ride',
  'long-ride': 'Long ride',
  'sweet-spot-ride': 'Sweet spot intervals',
  'threshold-ride': 'Threshold intervals',
  'vo2max-ride': 'VO2max intervals',
  'threshold-test-run': 'Threshold test',
  'threshold-test-ride': 'Threshold test',
  'strength-endurance': 'Strength',
  'strength-power': 'Strength and power',
  'strength-maintenance': 'Strength, shorter',
  'bodyweight-strength': 'Bodyweight strength',
  'bodyweight-power': 'Bodyweight power',
  'bodyweight-maintenance': 'Bodyweight strength, shorter',
  'full-body-endurance': 'Full-body strength',
  'full-body-maintenance': 'Full-body strength, shorter',
  'bodyweight-full-body': 'Bodyweight full body',
  'bodyweight-full-body-power': 'Bodyweight full-body power',
  'bodyweight-full-body-maintenance': 'Bodyweight full body, shorter',
  mobility: 'Mobility',
  'mobility-short': 'Mobility, shorter',
}

const SPORT_WORDS: Readonly<Record<string, string>> = {
  running: 'run',
  cycling: 'ride',
  strength: 'strength',
  mobility: 'mobility',
}

const KIND_WORDS: Readonly<Record<string, string>> = {
  easy: 'Easy',
  long: 'Long',
  hard: 'Hard',
}

/** What a Workout is called, such as "Threshold intervals", or the Goal Event's own name on its day. */
export const workoutTitle = (
  workout: Pick<PlannedWorkout, 'kind' | 'template' | 'sport'>,
  goalEventName: string | undefined
): string => {
  if (workout.kind === 'goal-event') return goalEventName ?? 'Goal event'
  const known =
    workout.template === null ? undefined : TEMPLATE_NAMES[workout.template]
  if (known !== undefined) return known
  const sport = SPORT_WORDS[workout.sport] ?? workout.sport
  const kind = KIND_WORDS[workout.kind]
  return kind === undefined
    ? sport.charAt(0).toUpperCase() + sport.slice(1)
    : `${kind} ${sport}`
}

/** The line under it: "55 min · 4 × 8 min · Z4", "55 min · 30 min test", or "Goal event · Priority A". */
export const workoutDetail = (
  workout: PlannedWorkout,
  priority: string | undefined
): string => {
  if (workout.kind === 'goal-event')
    return priority === undefined
      ? 'Goal event'
      : `Goal event · Priority ${priority}`
  const total =
    workout.minutes === null ? null : formatDuration(workout.minutes * 60)
  // A test is one effort as hard as the Athlete can hold, in no Zone.
  if (workout.template?.startsWith('threshold-test-') && workout.intervals)
    return [
      total,
      `${formatDuration(workout.intervals.repeats * workout.intervals.minutes * 60)} test`,
    ]
      .filter((part) => part !== null)
      .join(' · ')
  const parts = [
    total,
    workout.intervals === null
      ? null
      : `${workout.intervals.repeats} × ${formatDuration(workout.intervals.minutes * 60)}`,
    workout.zone === null ? null : `Z${workout.zone}`,
  ]
  return parts.filter((part) => part !== null).join(' · ')
}

// What each exercise is called on screen; one the app does not know yet is named from its key.
const EXERCISE_NAMES: Readonly<Record<string, string>> = {
  'back-squat': 'Back squat',
  'romanian-deadlift': 'Romanian deadlift',
  'split-squat': 'Split squat',
  'calf-raise': 'Calf raise',
  plank: 'Plank',
  'bulgarian-split-squat': 'Bulgarian split squat',
  'single-leg-glute-bridge': 'Single-leg glute bridge',
  'single-leg-hip-thrust': 'Single-leg hip thrust',
  'jump-squat': 'Jump squat',
  'push-up': 'Push-up',
  'single-leg-calf-raise': 'Single-leg calf raise',
  'side-plank': 'Side plank',
  'dumbbell-bench-press': 'Dumbbell bench press',
  'dumbbell-row': 'Dumbbell row',
  'dumbbell-overhead-press': 'Dumbbell overhead press',
  'inverted-row': 'Inverted row',
  'pike-push-up': 'Pike push-up',
  'hip-flexor-stretch': 'Hip flexor stretch',
  'hamstring-stretch': 'Hamstring stretch',
  'calf-stretch': 'Calf stretch',
  'quad-stretch': 'Quad stretch',
  'pigeon-stretch': 'Pigeon stretch',
  'childs-pose': 'Child’s pose',
}

/** An exercise's name by its key, as a person writes it. */
export const exerciseNameOf = (key: string): string =>
  EXERCISE_NAMES[key] ??
  key.charAt(0).toUpperCase() + key.slice(1).replaceAll('-', ' ')

// Named after a place, so they keep their capital mid-sentence.
const PROPER = /^(Bulgarian|Romanian) /

/** An exercise's name as it reads mid-sentence, such as "back squat" but "Bulgarian split squat". */
export const inSentence = (name: string): string =>
  PROPER.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1)

// No rest, as after the last of a circuit, says nothing.
// A no-break space keeps each number with its unit when a narrow line wraps.
const restText = (seconds: number): string | null => {
  if (seconds <= 0) return null
  return seconds % 60 === 0
    ? `rest ${seconds / 60}\u00a0min`
    : `rest ${seconds}\u00a0s`
}

const setsText = ({
  sets,
  reps,
  seconds,
  eachSide,
}: PlannedExercise): string => {
  const each =
    reps !== null
      ? ` × ${reps}`
      : seconds !== null
        ? ` × ${seconds}\u00a0s`
        : null
  const side = eachSide ? ' each side' : ''
  return each === null
    ? `${sets} ${sets === 1 ? 'set' : 'sets'}${side}`
    : `${sets}${each}${side}`
}

export interface ExerciseRow {
  /** Stable while the Workout is, even when one exercise comes twice. */
  readonly key: string
  readonly name: string
  /** "3 × 6", "3 × 8 each side" or "3 × 40 s". */
  readonly sets: string
  /** "60 kg", or how hard a set should feel, such as "leave 2 reps in reserve"; null for a hold without a weight. */
  readonly load: string | null
  /** "rest 3 min", null with no rest. */
  readonly rest: string | null
}

/** A strength or mobility Workout's exercises, each in its parts. */
export const exerciseRows = (
  exercises: readonly PlannedExercise[]
): ExerciseRow[] =>
  exercises.map((each, index) => ({
    key: `${index}-${each.exercise}`,
    name: each.name ?? exerciseNameOf(each.exercise),
    sets: setsText(each),
    load:
      each.kilograms !== null
        ? `${each.kilograms}\u00a0kg`
        : each.repsInReserve === null
          ? bodyweightEffort(each.exercise, each.reps)
          : `${each.repsInReserve} reps in reserve`,
    rest: restText(each.restSeconds),
  }))

/** A strength or mobility Workout's exercises, one a line: "Back squat · 3 × 6 · 2 reps in reserve · rest 3 min". */
export const exerciseLines = (
  exercises: readonly PlannedExercise[]
): string[] =>
  exerciseRows(exercises).map(({ name, sets, load, rest }) =>
    [name, sets, load, rest].filter((part) => part !== null).join(' · ')
  )

/** How VoiceOver reads a Zone, which the screen shortens to "Z4". */
export const spokenDetail = (detail: string): string =>
  detail.replace(/\bZ(\d+)\b/g, 'zone $1').replaceAll(' × ', ' times ')
