import { type ExerciseKey, REPS_IN_RESERVE } from './catalogue'
import { rangeOf } from './ranges'
import type { StrengthExercise } from './changes'
import { STRENGTH_SESSIONS } from './sessions'

/**
 * How to move, for each catalogue Exercise it suits: a full range and a fast
 * lift (Currier and others, 2026, mostly on people new to lifting). A plank
 * does not move and a jump is fast already. A row or a press overhead leaves
 * the speed out, our choice, since a jerk there costs control.
 */
const TECHNIQUE: Readonly<Partial<Record<ExerciseKey, string>>> = {
  'back-squat': 'Squat deep, stand up fast.',
  'romanian-deadlift': 'Lower to a full stretch, stand up fast.',
  'split-squat': 'Squat deep, stand up fast.',
  'bulgarian-split-squat': 'Squat deep, stand up fast.',
  'calf-raise': 'Heels right down, then up fast.',
  'single-leg-calf-raise': 'Heel right down, then up fast.',
  'single-leg-glute-bridge': 'Hips all the way up, fast.',
  'single-leg-hip-thrust': 'Hips all the way up, fast.',
  'push-up': 'Chest right down, push up fast.',
  'dumbbell-bench-press': 'Right down, push up fast.',
  'inverted-row': 'Chest to the bar, pull up fast.',
  'dumbbell-row': 'Use the full range.',
  'dumbbell-overhead-press': 'Use the full range.',
  'pike-push-up': 'Use the full range.',
}

/** How to move on an Exercise, or null where TrainWise has nothing to say, such as one from the Athlete's own list. */
export const techniqueOf = (key: string): string | null =>
  (TECHNIQUE as Readonly<Record<string, string>>)[key] ?? null

/** How hard a set done without a weight should feel; null for a hold, which has no reps to leave. */
export const bodyweightEffort = (
  key: string,
  reps: number | null
): string | null => {
  if (reps === null) return null
  // Jumps train speed, which is gone long before the reps are.
  return key === 'jump-squat'
    ? 'stop when your jumps get lower'
    : `leave ${REPS_IN_RESERVE} reps in reserve`
}

/** The session of recovery Weeks, Peak and Taper, or one the Athlete shortened, which is there to do less. */
export const isShorterSession = (minutes: number): boolean =>
  minutes <= STRENGTH_SESSIONS['bodyweight-maintenance'].minutes

/**
 * What to do once a bodyweight Exercise is too easy. Not in the shorter
 * session, which is there to do less, nor for a jump, whose reps stay few.
 */
export const tooEasyOf = (
  { exercise, sizedFrom, set, weighted }: StrengthExercise,
  minutes: number
): string | null => {
  const from = sizedFrom ?? exercise
  const most = rangeOf(from)?.each.high
  if (
    weighted ||
    set.reps === null ||
    most === undefined ||
    from === 'jump-squat' ||
    isShorterSession(minutes)
  )
    return null
  return set.reps < most
    ? `Too easy? Do up to ${most} reps, then lower slowly.`
    : 'Too easy? Lower slowly.'
}

/** What to read before a set, how to move and then what to do if it is too easy, or null for nothing. */
export const cueOf = (
  exercise: StrengthExercise,
  minutes: number
): string | null =>
  [techniqueOf(exercise.exercise), tooEasyOf(exercise, minutes)]
    .filter((part) => part !== null)
    .join(' ') || null
