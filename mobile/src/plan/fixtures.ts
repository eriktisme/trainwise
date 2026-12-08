import type { PlannedPhase, PlannedWeek, PlannedWorkout } from '@repo/contracts'

import { addDays } from './days'

/** A Workout for a spec, steady unless said otherwise. */
export const workout = (
  date: string,
  sport: PlannedWorkout['sport'],
  minutes: number,
  more: Partial<PlannedWorkout> = {}
): PlannedWorkout => ({
  date,
  sport,
  kind: sport === 'strength' ? 'strength' : 'easy',
  template: null,
  minutes,
  trainingLoad: minutes,
  goalEventId: null,
  intervals: null,
  zone: sport === 'strength' ? null : 2,
  ...more,
})

export const week = (
  startsOn: string,
  workouts: readonly PlannedWorkout[]
): PlannedWeek => ({
  startsOn,
  kind: 'loading',
  trainingLoad: workouts.reduce(
    (sum, each) => sum + (each.trainingLoad ?? 0),
    0
  ),
  minutes: workouts.reduce((sum, each) => sum + (each.minutes ?? 0), 0),
  workouts: [...workouts],
})

/** A Phase of `weeks` Weeks from a Monday, each with a run on Tuesday and a ride on Saturday. */
export const phase = (
  kind: string,
  startsOn: string,
  weeks: number,
  minutes = { run: 60, ride: 90 }
): PlannedPhase => ({
  kind,
  startsOn,
  endsOn: addDays(startsOn, weeks * 7 - 1),
  weeks: Array.from({ length: weeks }, (_, index) => {
    const monday = addDays(startsOn, index * 7)
    return week(monday, [
      workout(addDays(monday, 1), 'running', minutes.run),
      workout(addDays(monday, 5), 'cycling', minutes.ride),
    ])
  }),
})
