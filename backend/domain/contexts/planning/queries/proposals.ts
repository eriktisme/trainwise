import type { AthleteScope } from '@/domain/db/connection'

import { postgresAthletesProposals } from '../adapters/proposals-postgres'
import { postgresAthletesSeasonPlans } from '../adapters/season-plans-postgres'
import { applyChanges, keyedChangesOf, type Proposal } from '../domain/proposal'
import type { KeyedWorkout } from '../domain/workouts'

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
  return waiting.flatMap((proposal) => {
    const changed = applyChanges(current.plan, proposal.changes)
    return typeof changed === 'string'
      ? []
      : [{ proposal, changes: keyedChangesOf(changed, proposal.changes) }]
  })
}
