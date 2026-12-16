import { RACES_DAYS, recoverFromRace } from '@/domain/engine'

import {
  type RaceOfGoalEvent,
  recoveryProposalIdOf,
} from '../domain/goal-event'
import { daysBefore } from '../domain/season-plan'
import { keyedWorkoutsOf } from '../domain/workouts'
import type { RaceRecoveryPorts } from './ports'
import { draftProposal, type ProposalDrafted } from './proposals'
import { inputAt } from './season-plans'

/** What offering recovery came to for one race. */
export interface RecoveryOffered {
  readonly goalEventId: string
  readonly proposal: ProposalDrafted | { readonly status: 'nothing to ease' }
}

/**
 * Offers each A or B Goal Event raced lately a Proposal that recovers from
 * it, sized by the Training Engine to how long the race took, against the
 * current Season Plan. Each race is offered once, and again only when an
 * approval left its Proposal stale before the Athlete answered it, each
 * offer naming the one before, so one approved or declined is never asked
 * again. Nothing is drafted while the Athlete turned preparing Proposals
 * off.
 */
export const offerRaceRecovery = async (
  ports: RaceRecoveryPorts
): Promise<RecoveryOffered[]> => {
  const today = await ports.today()
  const races = (await ports.races(daysBefore(today, RACES_DAYS))).filter(
    ({ priority }) => priority !== 'C'
  )
  if (races.length === 0 || !(await ports.preparesProposals())) return []
  await ports.seasonPlans.lock()
  const current = await ports.seasonPlans.current()
  if (current === null) return []
  const offered: RecoveryOffered[] = []
  for (const race of races) {
    const id = await nextOfferOf(ports, race, current.id)
    if (id === null) continue
    const input = await inputAt(ports, current.input.startsOn)
    if (input === null) continue
    const made = recoverFromRace(input, current.plan, race, today)
    if (made.changes.length === 0) {
      offered.push({
        goalEventId: race.goalEventId,
        proposal: { status: 'nothing to ease' },
      })
      continue
    }
    const keys = new Map(
      keyedWorkoutsOf(current.plan).map(({ key, workout }) => [workout, key])
    )
    offered.push({
      goalEventId: race.goalEventId,
      proposal: await draftProposal(ports, {
        id,
        changes: made.changes.map(({ before, after }) => ({
          before: keys.get(before) ?? null,
          after,
        })),
        reasons: made.reasons,
      }),
    })
  }
  return offered
}

// The ID to offer the race's recovery under, or null when it waits against this Version or was answered.
const nextOfferOf = async (
  ports: RaceRecoveryPorts,
  race: RaceOfGoalEvent,
  currentId: string
): Promise<string | null> => {
  let last = await ports.proposals.find(recoveryProposalIdOf(race.goalEventId))
  if (last === null) return recoveryProposalIdOf(race.goalEventId)
  for (;;) {
    if (last.answer === 'approved' || last.answer === 'declined') return null
    const next = await ports.proposals.find(
      recoveryProposalIdOf(race.goalEventId, last.id)
    )
    if (next === null) break
    last = next
  }
  return last.draftedAgainstId === currentId
    ? null
    : recoveryProposalIdOf(race.goalEventId, last.id)
}
