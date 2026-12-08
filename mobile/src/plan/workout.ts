import type { PlannedWorkout } from '@repo/contracts'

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
  'strength-endurance': 'Strength',
  'strength-maintenance': 'Strength, shorter',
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
  workout: PlannedWorkout,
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

/** The line under it: "55 min · 4 × 8 min · Z4", or "Goal event · Priority A". */
export const workoutDetail = (
  workout: PlannedWorkout,
  priority: string | undefined
): string => {
  if (workout.kind === 'goal-event')
    return priority === undefined
      ? 'Goal event'
      : `Goal event · Priority ${priority}`
  const parts = [
    workout.minutes === null ? null : formatDuration(workout.minutes * 60),
    workout.intervals === null
      ? null
      : `${workout.intervals.repeats} × ${formatDuration(workout.intervals.minutes * 60)}`,
    workout.zone === null ? null : `Z${workout.zone}`,
  ]
  return parts.filter((part) => part !== null).join(' · ')
}

/** How VoiceOver reads a Zone, which the screen shortens to "Z4". */
export const spokenDetail = (detail: string): string =>
  detail.replace(/\bZ(\d+)\b/g, 'zone $1').replaceAll(' × ', ' times ')
