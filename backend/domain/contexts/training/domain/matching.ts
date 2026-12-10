import { dayIn } from '@/domain/platform/time-zone'

import type { Sport } from './activity'
import { type DoneActivity, workDoneIn, workRepeatsOf } from './comparison'
import type { PlannedWorkout } from './workout'

/** An Activity as matching reads it. */
export interface ActivityToMatch extends DoneActivity {
  readonly id: string
  readonly sport: Sport
  /** The day it started on where the Athlete was, or in UTC when the Provider did not say. */
  readonly day: string
}

// Half to twice the planned time is the Workout done short or long; outside it, it was something else.
const SHORTEST = 0.5
const LONGEST = 2
// A repeat more or fewer than planned weighs as much as a tenth of the time off.
const PER_REPEAT = 0.1
// A Workout still planned on the day goes before one moved off it.
const MOVED_AWAY = 1

/** How far an Activity is from a Workout, lower being closer, or null when it cannot be that Workout. */
export const distanceBetween = (
  activity: ActivityToMatch,
  workout: PlannedWorkout
): number | null => {
  const movedAway =
    activity.day !== workout.date && activity.day === workout.movedFrom
  if (
    activity.sport !== workout.sport ||
    (activity.day !== workout.date && !movedAway)
  )
    return null
  const away = movedAway ? MOVED_AWAY : 0
  // A Goal Event has no planned time: racing it on its day is it.
  if (workout.seconds === null) return away
  const ratio = activity.seconds / workout.seconds
  if (ratio < SHORTEST || ratio > LONGEST) return null
  const done = workDoneIn(activity)
  const repeats = workRepeatsOf(workout)
  const shape =
    done === null || repeats <= 1 ? 0 : Math.abs(done - repeats) * PER_REPEAT
  return Math.abs(Math.log(ratio)) + shape + away
}

/** The Workout that swapped days with this one, each moved off the other's day, when both are among `workouts`. */
export const swapPartnerOf = (
  workout: PlannedWorkout,
  workouts: readonly PlannedWorkout[]
): PlannedWorkout | undefined =>
  workout.movedFrom === null
    ? undefined
    : workouts.find(
        (other) =>
          other.date === workout.movedFrom && other.movedFrom === workout.date
      )

/**
 * Pairs Activities with the Workouts they carried out, each at most once,
 * closest pairs first, so two runs on a day with two planned runs each
 * take the one nearest in time and shape. Ties go by ID, so the same
 * Activities and Workouts always pair the same way.
 */
export const pair = (
  activities: readonly ActivityToMatch[],
  workouts: readonly PlannedWorkout[]
): ReadonlyMap<string, PlannedWorkout> => {
  const candidates = activities.flatMap((activity) =>
    workouts.flatMap((workout) => {
      const distance = distanceBetween(activity, workout)
      // A session swapped off the day weighs the same as the one swapped onto it, so the closer one is what was done.
      const even =
        activity.day !== workout.date &&
        swapPartnerOf(workout, workouts) !== undefined
      return distance === null
        ? []
        : [{ activity, workout, distance: distance - (even ? MOVED_AWAY : 0) }]
    })
  )
  candidates.sort(
    (a, b) =>
      a.distance - b.distance ||
      a.activity.id.localeCompare(b.activity.id) ||
      a.workout.id.localeCompare(b.workout.id)
  )
  const paired = new Map<string, PlannedWorkout>()
  const taken = new Set<string>()
  for (const { activity, workout } of candidates) {
    if (paired.has(activity.id) || taken.has(workout.id)) continue
    paired.set(activity.id, workout)
    taken.add(workout.id)
  }
  return paired
}

const DAY_MS = 24 * 60 * 60 * 1000
// The last time zone, twelve hours behind UTC, ends a day at noon UTC the day after.
const BEHIND_MS = 12 * 60 * 60 * 1000

/** The last day that has ended where the Athlete is, or everywhere on Earth while their phone has sent no time zone. */
export const lastDayEnded = (now: Date, timeZone: string | null): string =>
  timeZone === null
    ? new Date(now.getTime() - BEHIND_MS - DAY_MS).toISOString().slice(0, 10)
    : addDays(dayIn(now, timeZone), -1)

export const dayOf = (at: Date): string => at.toISOString().slice(0, 10)

/** The Athlete's day at `at`, or with no time zone the earliest day anywhere, so nothing closes before their day ends. */
export const dayWhere = (at: Date, timeZone: string | null): string =>
  timeZone === null
    ? new Date(at.getTime() - BEHIND_MS).toISOString().slice(0, 10)
    : dayIn(at, timeZone)

export const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10)
