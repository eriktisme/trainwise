import { describe, expect, it } from 'vitest'

import { type Judgement, planSeason, type Readiness } from '@/domain/engine'
import { input } from '@/domain/engine/examples'

import type { Proposal, ProposalAnswer } from '../domain/proposal'
import type { SeasonPlanVersion } from '../domain/season-plan'
import { keyedWorkoutsOf } from '../domain/workouts'
import { offerEasierDay } from './easier-day'
import type { ProposalPorts } from './ports'
import { approveProposal, declineProposal, waitingProposals } from './proposals'

// The plan's first Tuesday, with its hard run.
const TUESDAY = '2027-01-05'

const inMemory = () => {
  const versions: SeasonPlanVersion[] = [
    {
      id: 'first',
      basedOnId: null,
      engineVersion: '1.5.0',
      input: input(),
      plan: planSeason(input()),
      draftedAt: new Date(0),
    },
  ]
  const approved = ['first']
  const proposals: (Proposal & { answer: ProposalAnswer | null })[] = []
  const at = { done: false }
  const current = () =>
    versions.find((each) => each.id === approved.at(-1)) ?? null
  const ports: ProposalPorts = {
    inputFor: async () => input(),
    now: () => new Date(`${TUESDAY}T07:00:00Z`),
    today: async () => TUESDAY,
    todayDone: async () => at.done,
    seasonPlans: {
      lock: async () => {},
      find: async (id) => versions.find((each) => each.id === id) ?? null,
      current: async () => current(),
      newest: async () => versions.at(-1) ?? null,
      add: async (version) => {
        versions.push({ ...version, draftedAt: new Date(versions.length) })
      },
      approve: async (id) => {
        approved.push(id)
      },
    },
    proposals: {
      find: async (id) => proposals.find((each) => each.id === id) ?? null,
      add: async (proposal) => {
        proposals.push({ ...proposal, draftedAt: new Date(0), answer: null })
      },
      waiting: async (id) =>
        proposals.filter((p) => p.draftedAgainstId === id && !p.answer),
      answer: async (id, answer) => {
        const found = proposals.find((each) => each.id === id)
        if (found !== undefined) found.answer = answer
      },
    },
  }
  const todayIn = () => {
    const plan = current()?.plan
    return plan === undefined
      ? []
      : keyedWorkoutsOf(plan)
          .filter(({ workout }) => workout.date === TUESDAY)
          .map(({ workout }) => workout.kind)
  }
  return { ports, proposals, at, todayIn }
}

const morning = (judgement: Judgement | null): Readiness => ({
  day: TUESDAY,
  judgement,
  reasons: [
    { code: 'off', params: { part: 'resting-heart-rate', position: 'above' } },
    { code: 'off', params: { part: 'hrv', position: 'below' } },
  ],
  parts: [],
})

const offer = (ports: ProposalPorts, judgement: Judgement | null) =>
  offerEasierDay(ports, { id: 'tuesday', readiness: morning(judgement) })

describe('an easier day for Readiness', () => {
  it('offers one Proposal easing today’s hard run, which changes the plan only once approved', async () => {
    const { ports, proposals, todayIn } = inMemory()

    const first = await offer(ports, 'go-easier')
    const again = await offer(ports, 'easy-only')

    expect(first.proposal).toEqual({ status: 'drafted' })
    expect(again.proposal).toEqual({ status: 'already offered' })
    expect(proposals).toHaveLength(1)
    expect(proposals[0]?.reasons[0]).toEqual({
      code: 'readiness',
      params: { judgement: 'go-easier' },
    })
    expect(todayIn()).toEqual(['hard'])
    expect(await waitingProposals(ports)).toHaveLength(1)

    await approveProposal(ports, 'tuesday')

    expect(todayIn()).toEqual(['easy'])
  })

  it('leaves the plan as it was when declined, and offers no other that day', async () => {
    const { ports, proposals, todayIn } = inMemory()
    await offer(ports, 'go-easier')

    await declineProposal(ports, 'tuesday')
    const later = await offer(ports, 'easy-only')

    expect(later.proposal).toEqual({ status: 'already offered' })
    expect(proposals.map(({ answer }) => answer)).toEqual(['declined'])
    expect(todayIn()).toEqual(['hard'])
  })

  it('withdraws it once Readiness recovers, and once an Activity carries out a Workout of today', async () => {
    const recovered = inMemory()
    await offer(recovered.ports, 'go-easier')
    const done = inMemory()
    await offer(done.ports, 'go-easier')

    const back = await offer(recovered.ports, 'ready')
    done.at.done = true
    const after = await offer(done.ports, 'go-easier')

    expect([back.withdrawn, after.withdrawn]).toEqual([1, 1])
    expect(
      [...recovered.proposals, ...done.proposals].map(({ answer }) => answer)
    ).toEqual(['withdrawn', 'withdrawn'])
    expect(await approveProposal(done.ports, 'tuesday')).toMatchObject({
      reason: 'proposal moved on',
    })
    expect(done.todayIn()).toEqual(['hard'])
  })

  it('proposes nothing on a ready morning', async () => {
    const { ports, proposals } = inMemory()

    await offer(ports, 'ready')

    expect(proposals).toEqual([])
  })
})
