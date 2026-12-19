import { WorkoutOptions as PhoneOptions } from '@repo/contracts'

import { type OptionsOfWorkout, workoutIdOf } from '@/domain/contexts/planning'
import type { Workout } from '@/domain/engine'
import { log } from '@/domain/platform/log'

import { zoneOf } from './season-plans'

// What a shortened or eased Workout becomes, as the phone shows it until the next Update brings it whole.
const becomes = (workout: Workout) => {
  if (workout.kind === 'goal-event') return undefined
  const base = { kind: workout.kind, template: workout.template }
  if (workout.kind === 'strength' || workout.kind === 'mobility')
    return { ...base, intervals: null, zone: null }
  const { main } = workout
  return 'repeats' in main
    ? {
        ...base,
        intervals: { repeats: main.repeats, minutes: main.work.minutes },
        zone: zoneOf(main.work),
      }
    : { ...base, intervals: null, zone: zoneOf(main) }
}

// The most Workouts with options an Update carries, as the contract allows: two a day, on a double day, from today to the end of next Week is 28.
const MOST_WORKOUTS = 30

/** Each Workout's Workout Options as the phone keeps them, every Workout named by its ID. */
export const workoutOptionsForPhone = (
  offered: readonly OptionsOfWorkout[],
  athleteId: string
): PhoneOptions[] => {
  const sent = offered.flatMap(({ key, options }) => {
    const workoutId = workoutIdOf(athleteId, key)
    const parsed = PhoneOptions.safeParse({
      workoutId,
      options: options.map((option) => ({
        kind: option.kind,
        date: option.workout.date,
        swapWith:
          option.swapWith === null
            ? null
            : workoutIdOf(athleteId, option.swapWith),
        minutes:
          option.workout.kind === 'goal-event' ? 0 : option.workout.minutes,
        trainingLoad:
          option.workout.kind === 'goal-event'
            ? 0
            : option.workout.trainingLoad,
        weekTrainingLoad: option.week.trainingLoad,
        weekMinutes: option.week.minutes,
        breaks: option.violations,
        ...(option.kind === 'shorten' || option.kind === 'ease'
          ? { becomes: becomes(option.workout) }
          : {}),
      })),
    })
    if (parsed.success) return [parsed.data]
    // One the phone could not read would stop every Update it is in, so it is never sent.
    log({
      service: 'api',
      event: 'workout options not sent',
      workoutId,
      reason: parsed.error.issues
        .slice(0, 3)
        .map(({ path }) => path.join('.'))
        .join(' '),
    })
    return []
  })
  if (sent.length > MOST_WORKOUTS)
    log({
      service: 'api',
      event: 'workout options cut',
      // How many Workouts had options; the first MOST_WORKOUTS are sent.
      count: sent.length,
    })
  return sent.slice(0, MOST_WORKOUTS)
}
