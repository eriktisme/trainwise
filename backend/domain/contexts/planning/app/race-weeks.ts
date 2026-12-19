import { RACE_WEEK_DAYS, type RaceWeek, raceWeeks } from '@/domain/engine'

import type { GoalEvent } from '../domain/goal-event'
import { keyedWorkoutsOf } from '../domain/workouts'
import type { ProposalPorts } from './ports'
import {
  type LoadedPlan,
  loadedPlan,
  type OptionsOfWorkout,
  optionsOfPlan,
} from './workout-options'

/** A Race Week with its Taper's Workouts named by their keys. */
export interface KeyedRaceWeek extends Omit<RaceWeek, 'taper'> {
  readonly taper: readonly string[]
}

const DAY_MS = 86_400_000

/**
 * Whether an A or B Goal Event is close enough to have a Race Week on any
 * Athlete's today, a day either side of UTC, so an Update loads nothing more
 * when none is.
 */
export const raceWeekNear = (
  goalEvents: readonly Pick<GoalEvent, 'date' | 'priority'>[],
  now: Date
): boolean => {
  const from = new Date(now.getTime() - DAY_MS).toISOString().slice(0, 10)
  const until = new Date(now.getTime() + (RACE_WEEK_DAYS + 1) * DAY_MS)
    .toISOString()
    .slice(0, 10)
  return goalEvents.some(
    ({ date, priority }) => priority !== 'C' && date >= from && date <= until
  )
}

const raceWeeksOfPlan = ({
  plan,
  input,
  today,
}: LoadedPlan): KeyedRaceWeek[] => {
  const keyOf = new Map(
    keyedWorkoutsOf(plan).map(({ key, workout }) => [workout, key])
  )
  return raceWeeks(input, plan, today.date).map((week) => ({
    ...week,
    taper: week.taper.flatMap((workout) => keyOf.get(workout) ?? []),
  }))
}

/**
 * What an Update's last page works out from the current Season Plan: the
 * Workout Options, and the Race Weeks when one may be near, loading the plan
 * and the Athlete's inputs once for both.
 */
export const lastPageOf = async (
  ports: ProposalPorts,
  { raceWeeks: wanted }: { readonly raceWeeks: boolean }
): Promise<{
  readonly workoutOptions: OptionsOfWorkout[]
  readonly raceWeeks: KeyedRaceWeek[]
}> => {
  const loaded = await loadedPlan(ports)
  if (loaded === null) return { workoutOptions: [], raceWeeks: [] }
  return {
    workoutOptions: optionsOfPlan(loaded, true),
    raceWeeks: wanted ? raceWeeksOfPlan(loaded) : [],
  }
}
