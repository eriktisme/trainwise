import type { GoalEvent } from './inputs'
import {
  EASY_LEAST_MINUTES,
  HALF_MARATHON,
  LONG_ENOUGH_SHARE,
  LONG_LEAST_MINUTES,
  LONG_RIDE_MOST_MINUTES,
  LONG_RIDE_STEP_MINUTES,
  LONG_RUN_MOST_MINUTES,
  LONG_RUN_STEP_MINUTES,
  longMostMinutes,
  RUN_GROWTH_PERCENT,
  RUN_WINDOW_DAYS,
} from './rules'

/** One run, done or planned, by its day's number. */
export interface RunOn {
  readonly n: number
  readonly minutes: number
}

/** The longest run of the 30 days before a day, in minutes; 0 without one. */
export const longestRunBefore = (runs: readonly RunOn[], n: number): number =>
  runs.reduce(
    (most, run) =>
      run.n < n && run.n >= n - RUN_WINDOW_DAYS && run.minutes > most
        ? run.minutes
        : most,
    0
  )

/**
 * The most minutes a run may take after a longest one: 10% more, and never
 * under the shortest session, so a runner with none starts there. Under the
 * shortest long run it counts whole minutes, since 10% of a short run is less
 * than the usual step of 5 and the runs would never grow.
 */
export const mostRunMinutes = (longest: number): number => {
  const most = Math.max(
    EASY_LEAST_MINUTES,
    Math.floor((longest * (100 + RUN_GROWTH_PERCENT)) / 100)
  )
  return most < LONG_LEAST_MINUTES.running ? most : Math.floor(most / 5) * 5
}

/** Whether the long run grows towards this Anchor: an A half marathon or longer run. */
export const growsLongRun = (
  anchor: GoalEvent | null
): anchor is GoalEvent & { readonly sport: 'running' } =>
  anchor !== null &&
  anchor.sport === 'running' &&
  anchor.priority === 'A' &&
  anchor.distanceMeters >= HALF_MARATHON

/**
 * What the long run aims for this many loading Weeks before Peak: what a
 * Forecast calls long enough by Peak, a step less each Week before it. Worked
 * back from the race, so a plan drafted again mid-season aims for the same.
 */
export const longRunAim = (anchor: GoalEvent, weeksBefore: number): number =>
  longMostMinutes('running', anchor) * LONG_ENOUGH_SHARE -
  LONG_RUN_STEP_MINUTES * weeksBefore

/** As long as the longest run of the 30 days before, up to the longest long run planned for anyone. */
export const longRunKept = (longest: number): number =>
  Math.min(longest, LONG_RUN_MOST_MINUTES)

/**
 * What the long ride aims for in a loading or Peak Week: as long as the
 * longest ride of the 30 days before, and a step longer in a loading Week
 * while an A or B ride is ahead, up to the most for that ride.
 */
export const longRideAim = (
  longest: number,
  towards: GoalEvent | null,
  grows: boolean
): number =>
  Math.max(
    Math.min(longest, LONG_RIDE_MOST_MINUTES),
    grows && towards !== null
      ? Math.min(
          longest + LONG_RIDE_STEP_MINUTES,
          longMostMinutes('cycling', towards)
        )
      : 0
  )
