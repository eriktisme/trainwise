import { easierDay, type Readiness, type Workout } from '@/domain/engine'

import type { Proposal } from '../domain/proposal'
import { keyedWorkoutsOf } from '../domain/workouts'
import type { ProposalPorts } from './ports'
import { draftProposal, type ProposalDrafted, todayOf } from './proposals'
import { inputAt } from './season-plans'

/** What offering an easier day came to, and how many waiting ones it withdrew. */
export interface EasierDayOffered {
  readonly withdrawn: number
  readonly proposal:
    | ProposalDrafted
    | {
        readonly status:
          | 'no season plan'
          | 'not offered today'
          | 'already offered'
          | 'nothing to ease'
      }
}

const isEasierDay = (proposal: Proposal) =>
  proposal.reasons.some(({ code }) => code === 'readiness')

/**
 * Offers an easier version of today as a Proposal, named `id`, when today's
 * Readiness says to go easier or easy only and today holds a hard or long
 * Workout, while no Activity has been matched to a Workout of today. At most
 * one a day: once `id` was drafted, whatever the answer, none is drafted
 * again. A waiting one is withdrawn once Readiness recovers, something today
 * is done, or its day has passed, so it is never offered when it no longer
 * holds. `readiness` is worked out afresh by the caller, never read as stored.
 */
export const offerEasierDay = async (
  ports: ProposalPorts,
  { id, readiness }: { readonly id: string; readonly readiness: Readiness }
): Promise<EasierDayOffered> => {
  await ports.seasonPlans.lock()
  const current = await ports.seasonPlans.current()
  if (current === null)
    return { withdrawn: 0, proposal: { status: 'no season plan' } }
  const today = await todayOf(ports)
  const offered =
    readiness.day === today.date &&
    !today.done &&
    (readiness.judgement === 'go-easier' || readiness.judgement === 'easy-only')
  const stale = (await ports.proposals.waiting(current.id)).filter(
    (proposal) => isEasierDay(proposal) && (proposal.id !== id || !offered)
  )
  for (const proposal of stale)
    await ports.proposals.answer(proposal.id, 'withdrawn', null)
  const withdrawn = stale.length
  if (!offered) return { withdrawn, proposal: { status: 'not offered today' } }
  if ((await ports.proposals.find(id)) !== null)
    return { withdrawn, proposal: { status: 'already offered' } }
  const input = await inputAt(ports, current.input.startsOn)
  if (input === null)
    return {
      withdrawn,
      proposal: { status: 'not drafted', reason: 'no availability' },
    }
  const made = easierDay(input, current.plan, readiness)
  if (made === null)
    return { withdrawn, proposal: { status: 'nothing to ease' } }
  const keyOf = new Map<Workout, string>(
    keyedWorkoutsOf(current.plan).map(({ key, workout }) => [workout, key])
  )
  return {
    withdrawn,
    proposal: await draftProposal(ports, {
      id,
      changes: [...made.changes, ...made.buildsBack].map(({ from, to }) => ({
        before: keyOf.get(from) ?? null,
        after: to,
      })),
      reasons: made.reasons,
    }),
  }
}
