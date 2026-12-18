import { describe, expect, it } from 'vitest'

import { type Judgement, planSeason, type Readiness } from '@/domain/engine'
import { input } from '@/domain/engine/examples'

import type { Proposal, ProposalAnswer } from '../domain/proposal'
import type { SeasonPlanVersion } from '../domain/season-plan'
import { keyedWorkoutsOf } from '../domain/workouts'
import { offerEasierDay } from './easier-day'
import type { EasierDayPorts } from './ports'
import {
  approveProposal,
  draftProposal,
  draftTestProposal,
  waitingProposals,
} from './proposals'

import { NO_DECLINES } from '@/tests/declines'

// The plan's first Tuesday, with its hard run.
const TUESDAY = '2027-01-05'

const inMemory = (prepares = true) => {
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
  const current = () =>
    versions.find((each) => each.id === approved.at(-1)) ?? null
  const ports: EasierDayPorts = {
    inputFor: async () => input(),
    now: () => new Date(`${TUESDAY}T07:00:00Z`),
    today: async () => TUESDAY,
    todayDone: async () => false,
    setHoursPerWeek: async () => {},
    takeDayOutOfInterruption: async () => {},
    preparesProposals: async () => prepares,
    seasonPlans: {
      lock: async () => {},
      ...NO_DECLINES,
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
      draftedSince: async () => proposals,
      answer: async (id, answer) => {
        const found = proposals.find((each) => each.id === id)
        if (found !== undefined) found.answer = answer
      },
    },
  }
  return { ports, proposals }
}

const morning = (judgement: Judgement): Readiness => ({
  day: TUESDAY,
  judgement,
  reasons: [
    { code: 'off', params: { part: 'resting-heart-rate', position: 'above' } },
    { code: 'off', params: { part: 'hrv', position: 'below' } },
  ],
  parts: [],
})

const offer = (ports: EasierDayPorts, judgement: Judgement) =>
  offerEasierDay(ports, {
    readiness: morning(judgement),
    idOf: (version, said, drafted) => `${version}-${said}-${drafted}`,
  })

describe('an easier day for Readiness', () => {
  it('offers one Proposal easing today’s hard run, and keeps it when easy only follows, since it leaves nothing hard', async () => {
    const { ports, proposals } = inMemory()

    const first = await offer(ports, 'go-easier')
    const again = await offer(ports, 'easy-only')

    expect(first.proposal).toEqual({ status: 'drafted' })
    expect(again.proposal).toEqual({ status: 'already offered' })
    expect(proposals).toHaveLength(1)
    expect(proposals[0]?.reasons[0]).toEqual({
      code: 'readiness',
      params: { judgement: 'go-easier', day: TUESDAY },
    })
    expect(await waitingProposals(ports)).toHaveLength(1)
  })

  it('drafts it again when another approval replaces the Version it was drafted against', async () => {
    const { ports, proposals } = inMemory()
    await offer(ports, 'go-easier')
    await draftTestProposal(ports, 'other')
    await approveProposal(ports, 'other')

    const again = await offer(ports, 'go-easier')

    expect(again.proposal).toEqual({ status: 'drafted' })
    expect(proposals.map(({ id, answer }) => [id, answer])).toEqual([
      ['first-go-easier-0', 'withdrawn'],
      ['other', 'approved'],
      [expect.not.stringContaining('first'), null],
    ])
  })

  it('drafts it once more when easy only follows go easier and today would still hold a hard Workout, withdraws it once ready, and drafts it again when low once more', async () => {
    const { ports, proposals } = inMemory()
    const hard = keyedWorkoutsOf(planSeason(input())).find(
      ({ workout }) => workout.date === TUESDAY
    )
    if (hard === undefined || hard.workout.kind === 'goal-event')
      throw new Error('No hard run on Tuesday.')
    // A go easier Proposal that only shortened the hard run, so it stays hard.
    await draftProposal(ports, {
      id: 'first-go-easier',
      changes: [
        {
          before: hard.key,
          after: { ...hard.workout, minutes: hard.workout.minutes - 5 },
        },
      ],
      reasons: [
        { code: 'readiness', params: { judgement: 'go-easier', day: TUESDAY } },
      ],
    })

    const worse = await offer(ports, 'easy-only')
    const again = await offer(ports, 'easy-only')
    const ready = await offer(ports, 'ready')
    const low = await offer(ports, 'easy-only')

    expect([worse.withdrawn, worse.proposal]).toEqual([
      1,
      { status: 'drafted' },
    ])
    expect(again.proposal).toEqual({ status: 'already offered' })
    expect(ready.withdrawn).toBe(1)
    expect(low.proposal).toEqual({ status: 'drafted' })
    expect(proposals.map(({ answer }) => answer)).toEqual([
      'withdrawn',
      'withdrawn',
      null,
    ])
  })

  it('drafts none while the Athlete has turned off preparing Proposals, yet still withdraws one gone stale', async () => {
    const { ports, proposals } = inMemory(false)
    await draftTestProposal(ports, 'other')
    await approveProposal(ports, 'other')
    proposals.splice(0)
    // One a moment ago, against the Version that approval replaced.
    await ports.proposals.add({
      id: 'earlier',
      draftedAgainstId: 'first',
      engineVersion: '1.5.0',
      input: input(),
      changes: [],
      reasons: [
        { code: 'readiness', params: { judgement: 'go-easier', day: TUESDAY } },
      ],
    })

    const offered = await offer(ports, 'go-easier')

    expect(offered).toEqual({
      withdrawn: 1,
      proposal: { status: 'not preparing' },
    })
    expect(proposals.map(({ answer }) => answer)).toEqual(['withdrawn'])
  })
})
