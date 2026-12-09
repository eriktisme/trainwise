import { timeZoneOf } from '@/domain/contexts/athletes'
import type { AthleteScope } from '@/domain/db/connection'

import { postgresAthletesProposals } from '../adapters/proposals-postgres'
import { postgresAthletesSeasonPlans } from '../adapters/season-plans-postgres'
import { applyChanges, keyedChangesOf, type Proposal } from '../domain/proposal'
import { todayFor } from '../domain/season-plan'
import type { KeyedWorkout } from '../domain/workouts'

/** The Athlete's today, from the time zone their phone last sent. */
export const athleteToday = async (athlete: AthleteScope): Promise<string> =>
  todayFor(new Date(), await timeZoneOf(athlete))

/** A Proposal waiting for the Athlete, with the key each changed Workout has before and will have after. */
export interface WaitingProposal {
  readonly proposal: Proposal
  readonly changes: readonly {
    readonly before: string | null
    readonly after: KeyedWorkout | null
  }[]
}

/**
 * The Proposals the Athlete may still approve: drafted against the current
 * Season Plan and not yet answered, oldest first. One drafted against an
 * older Version would only be refused, so it is left out.
 */
export const proposalsOf = async (
  athlete: AthleteScope
): Promise<WaitingProposal[]> => {
  const current = await postgresAthletesSeasonPlans(athlete).current()
  if (current === null) return []
  const waiting = await postgresAthletesProposals(athlete).waiting(current.id)
  const today = await athleteToday(athlete)
  // One for a day that has begun would only be refused, so it is left out too.
  return waiting.flatMap((proposal) => {
    const changed = applyChanges(current.plan, proposal.changes, today)
    return typeof changed === 'string'
      ? []
      : [{ proposal, changes: keyedChangesOf(changed, proposal.changes) }]
  })
}
