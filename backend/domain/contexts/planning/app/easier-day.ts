import {
  easierDay,
  type Judgement,
  type Readiness,
  type SeasonPlan,
  type Workout,
} from '@/domain/engine'

import type { Proposal } from '../domain/proposal'
import { daysBefore } from '../domain/season-plan'
import { keyedWorkoutsOf } from '../domain/workouts'
import type { EasierDayPorts } from './ports'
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
          | 'already answered'
          | 'nothing to ease'
          | 'not preparing'
      }
}

const isLow = (judgement: Judgement | null) =>
  judgement === 'go-easier' || judgement === 'easy-only'

const readinessOf = (proposal: Proposal) =>
  proposal.reasons.find(({ code }) => code === 'readiness')?.params

const isEasierDay = (proposal: Proposal) => readinessOf(proposal) !== undefined

// Whether today would still hold a hard Workout once the Proposal is approved, which easy only does not allow.
const leavesHard = (plan: SeasonPlan, proposal: Proposal, today: string) => {
  const changed = new Set(proposal.changes.map(({ before }) => before))
  const kept = keyedWorkoutsOf(plan)
    .filter(({ key, workout }) => workout.date === today && !changed.has(key))
    .map(({ workout }) => workout)
  const arriving = proposal.changes.flatMap(({ after }) =>
    after?.date === today ? [after] : []
  )
  return [...kept, ...arriving].some(({ kind }) => kind === 'hard')
}

/**
 * Offers an easier version of today as a Proposal when today's Readiness
 * says to go easier or easy only and today holds a hard or long Workout,
 * while no Activity has been matched to a Workout of today. Another
 * approval, or going from go easier to easy only while it still leaves a
 * hard Workout today, withdraws it and drafts it again, as does a low
 * morning again after a ready one; once the Athlete approves or declines
 * one, none is drafted again that day. A waiting one is withdrawn once
 * Readiness recovers, something today is done, or its day has passed.
 * `readiness` is worked out afresh by the caller, never read as stored.
 */
export const offerEasierDay = async (
  ports: EasierDayPorts,
  {
    readiness,
    idOf,
  }: {
    readonly readiness: Readiness
    readonly idOf: (
      versionId: string,
      judgement: Judgement,
      drafted: number
    ) => string
  }
): Promise<EasierDayOffered> => {
  const notOffered = (withdrawn: number): EasierDayOffered => ({
    withdrawn,
    proposal: { status: 'not offered today' },
  })
  const unlocked = await ports.seasonPlans.current()
  if (unlocked === null)
    return { withdrawn: 0, proposal: { status: 'no season plan' } }
  // Most mornings are ready with nothing waiting, so they never take the lock.
  if (
    !isLow(readiness.judgement) &&
    !(await ports.proposals.waiting(unlocked.id)).some(isEasierDay)
  )
    return notOffered(0)
  await ports.seasonPlans.lock()
  const current = await ports.seasonPlans.current()
  if (current === null)
    return { withdrawn: 0, proposal: { status: 'no season plan' } }
  const today = await todayOf(ports)
  const { judgement } = readiness
  const offered =
    judgement !== null &&
    isLow(judgement) &&
    readiness.day === today.date &&
    !today.done
  // A waiting one holds while it eases today under the same judgement, or still leaves nothing hard once easy only follows go easier.
  const keeps = (proposal: Proposal) => {
    const was = readinessOf(proposal)
    return (
      offered &&
      was?.day === today.date &&
      (was.judgement === judgement ||
        (was.judgement === 'go-easier' &&
          judgement === 'easy-only' &&
          !leavesHard(current.plan, proposal, today.date)))
    )
  }
  const todays = (
    await ports.proposals.draftedSince(daysBefore(today.date, 1))
  ).filter((proposal) => readinessOf(proposal)?.day === today.date)
  // Numbered by those already drafted today, so one drafted again never takes an earlier one's ID.
  const id = offered ? idOf(current.id, judgement, todays.length) : null
  const waiting = (await ports.proposals.waiting(current.id)).filter(
    isEasierDay
  )
  // One against a Version since replaced is never offered, so it is answered too.
  const stale = [
    ...waiting.filter((proposal) => !keeps(proposal)),
    ...todays.filter(
      ({ answer, draftedAgainstId }) =>
        answer === null && draftedAgainstId !== current.id
    ),
  ]
  for (const proposal of stale)
    await ports.proposals.answer(proposal.id, 'withdrawn', null)
  const withdrawn = stale.length
  if (id === null) return notOffered(withdrawn)
  if (waiting.some(keeps))
    return { withdrawn, proposal: { status: 'already offered' } }
  if (
    todays.some(({ answer }) => answer === 'approved' || answer === 'declined')
  )
    return { withdrawn, proposal: { status: 'already answered' } }
  // Turned off, it stops drafting, never the withdrawing of what no longer holds.
  if (!(await ports.preparesProposals()))
    return { withdrawn, proposal: { status: 'not preparing' } }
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
  // The session swapped off today names the one brought onto it, so matching knows which of the two an Activity today was.
  const partnerOf = new Map(
    made.swaps.map(({ off, onto }) => [off, keyOf.get(onto)])
  )
  const naming = (from: Workout, to: Workout): Workout => {
    const partner = partnerOf.get(from)
    return partner === undefined
      ? to
      : {
          ...to,
          reasons: to.reasons.map((each) =>
            each.code === 'swapped-for-readiness'
              ? { ...each, params: { ...each.params, with: partner } }
              : each
          ),
        }
  }
  return {
    withdrawn,
    proposal: await draftProposal(ports, {
      id,
      changes: [...made.changes, ...made.buildsBack].map(({ from, to }) => ({
        before: keyOf.get(from) ?? null,
        after: naming(from, to),
      })),
      reasons: made.reasons,
    }),
  }
}
