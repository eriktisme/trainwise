import { type RaceWeek, raceWeeks } from '@/domain/engine'

import { keyedWorkoutsOf } from '../domain/workouts'
import type { ProposalPorts } from './ports'
import { inputAt } from './season-plans'

/** A Race Week with its Taper's Workouts named by their keys. */
export interface KeyedRaceWeek extends Omit<RaceWeek, 'taper'> {
  readonly taper: readonly string[]
}

/**
 * The Race Week of each A or B Goal Event of the current Season Plan, from
 * 7 days before it, under the Athlete's Goal Events and Thresholds as they
 * are now, as an Update carries them.
 */
export const raceWeeksNow = async (
  ports: Pick<ProposalPorts, 'seasonPlans' | 'inputFor' | 'now' | 'today'>
): Promise<KeyedRaceWeek[]> => {
  const current = await ports.seasonPlans.current()
  if (current === null) return []
  const input = await inputAt(ports, current.input.startsOn)
  if (input === null) return []
  const keyOf = new Map(
    keyedWorkoutsOf(current.plan).map(({ key, workout }) => [workout, key])
  )
  return raceWeeks(input, current.plan, await ports.today()).map((week) => ({
    ...week,
    taper: week.taper.flatMap((workout) => keyOf.get(workout) ?? []),
  }))
}
