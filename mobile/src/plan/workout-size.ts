import type { PlannedWorkout } from '@repo/contracts'

/** What a Workout adds to its Week, as TrainWise counts it: a Goal Event nothing, mobility only its minutes. */
export const sizeOf = ({ kind, trainingLoad, minutes }: PlannedWorkout) => ({
  load: kind === 'goal-event' || kind === 'mobility' ? 0 : (trainingLoad ?? 0),
  minutes: kind === 'goal-event' ? 0 : (minutes ?? 0),
})

export const totalOf = (
  workouts: readonly PlannedWorkout[],
  of: 'load' | 'minutes'
): number => workouts.reduce((sum, each) => sum + sizeOf(each)[of], 0)
