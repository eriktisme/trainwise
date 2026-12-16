import {
  CONDITION_DAYS,
  type LoadedDay,
  moreAvailabilityFor,
  OVER_PLAN_WEEKS,
  planSeason,
  type Reason,
} from '@/domain/engine'

import { weekOf } from '../domain/forecast'
import type { KeptWeek } from '../domain/kept-week'
import { scenarioChanges } from '../domain/scenario'
import { daysBefore } from '../domain/season-plan'
import type { ProposalPorts } from './ports'
import { draftProposal, type ProposalDrafted } from './proposals'
import { inputAt } from './season-plans'

export interface MoreAvailabilityPorts extends ProposalPorts {
  /** False once the Athlete turned off preparing Proposals in their Coach Settings. */
  readonly preparesProposals: () => Promise<boolean>
  /** Every Week judged, oldest first. */
  readonly keptWeeks: () => Promise<readonly KeptWeek[]>
  /** The minutes the approved Season Plan held in the Week starting on that Monday. */
  readonly minutesPlanned: (weekOf: string) => Promise<number>
  /** The Training Load done on each day from `from` to today. */
  readonly loadsSince: (from: string) => Promise<readonly LoadedDay[]>
  /** The ID of the offer resting on the two Weeks up to the one starting on that Monday. */
  readonly idOf: (weekOf: string) => string
}

/** What offering more Availability came to. */
export type MoreAvailabilityOffered =
  | ProposalDrafted
  | {
      readonly status:
        | 'not preparing'
        | 'no week just judged'
        | 'offered already'
        | 'no season plan'
        | 'not over plan'
    }

// The Weeks a Proposal changes; approving it drafts the whole plan again for the rest.
const WEEKS_AHEAD = 4

/**
 * Offers more Availability as a Proposal once the last two Weeks judged,
 * the newer one the Week just ended, were each done well over plan, as the
 * engine's `moreAvailabilityFor` decides, Fatigue included. Its changes are
 * what the Training Engine plans differently with the raised hours over the
 * next WEEKS_AHEAD Weeks, from tomorrow, or from next Monday when this
 * Week's rest would break a rule. One is offered for two Weeks at most once,
 * and never for a Week an earlier offer rested on, answered or not, so a
 * declined offer is not made again for the same Weeks. `closed` holds the
 * Weeks judged just now, so a first look back over history offers nothing
 * for Weeks long gone.
 */
export const offerMoreAvailability = async (
  ports: MoreAvailabilityPorts,
  closed: readonly KeptWeek[]
): Promise<MoreAvailabilityOffered> => {
  if (!(await ports.preparesProposals())) return { status: 'not preparing' }
  const today = await ports.today()
  const weeks = await ports.keptWeeks()
  const newest = weeks.at(-1)
  if (
    newest === undefined ||
    newest.weekOf !== daysBefore(weekOf(today), 7) ||
    !closed.some(({ weekOf: monday }) => monday === newest.weekOf)
  )
    return { status: 'no week just judged' }
  await ports.seasonPlans.lock()
  const id = ports.idOf(newest.weekOf)
  if (
    (await ports.proposals.find(id)) !== null ||
    (await ports.proposals.find(ports.idOf(daysBefore(newest.weekOf, 7)))) !==
      null
  )
    return { status: 'offered already' }
  const current = await ports.seasonPlans.current()
  if (current === null) return { status: 'no season plan' }
  const input = await inputAt(ports, current.input.startsOn)
  if (input === null)
    return { status: 'not drafted', reason: 'no availability' }
  const raise = moreAvailabilityFor({
    today,
    loads: await ports.loadsSince(daysBefore(today, CONDITION_DAYS + 1)),
    hoursPerWeek: input.availability.hoursPerWeek,
    weeks: await Promise.all(
      weeks.slice(-OVER_PLAN_WEEKS).map(async (week) => ({
        ...week,
        plannedMinutes: await ports.minutesPlanned(week.weekOf),
      }))
    ),
  })
  if (raise === null) return { status: 'not over plan' }
  const base = planSeason(input)
  const raised = planSeason({
    ...input,
    availability: { ...input.availability, hoursPerWeek: raise.to },
  })
  const reason: Reason = { code: 'more-availability', params: { ...raise } }
  let drafted: ProposalDrafted = {
    status: 'not drafted',
    reason: 'no changes',
  }
  for (const from of [today, daysBefore(weekOf(today), -6)]) {
    const changes = scenarioChanges(
      current.plan,
      base,
      raised,
      from,
      daysBefore(from, -7 * WEEKS_AHEAD)
    )
    drafted = await draftProposal(ports, { id, changes, reasons: [reason] })
    if (drafted.status !== 'rejected') return drafted
  }
  return drafted
}
