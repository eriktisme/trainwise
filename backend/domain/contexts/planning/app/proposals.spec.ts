import { describe, expect, it } from 'vitest'

import { planSeason, type Workout } from '@/domain/engine'
import { input } from '@/domain/engine/examples'

import type { Proposal, ProposalAnswer } from '../domain/proposal'
import type { SeasonPlanVersion } from '../domain/season-plan'
import { keyedWorkoutsOf } from '../domain/workouts'
import type { ProposalPorts } from './ports'
import { approveProposal, declineProposal, draftProposal } from './proposals'

const inMemory = () => {
  const plan = planSeason(input())
  const versions: SeasonPlanVersion[] = [
    {
      id: 'first',
      basedOnId: null,
      engineVersion: plan.engineVersion,
      input: input(),
      plan,
      draftedAt: new Date(0),
    },
  ]
  const approved = ['first']
  const proposals: (Proposal & { answer: ProposalAnswer | null })[] = []
  const ports: ProposalPorts = {
    seasonPlans: {
      lock: async () => {},
      find: async (id) => versions.find((each) => each.id === id) ?? null,
      current: async () =>
        versions.find((each) => each.id === approved.at(-1)) ?? null,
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
      answer: async (id, answer) => {
        const found = proposals.find((each) => each.id === id)
        if (found !== undefined) found.answer = answer
      },
    },
  }
  return { ports, versions, approved, proposals }
}

const workoutAt = (version: SeasonPlanVersion, key: string): Workout => {
  const found = keyedWorkoutsOf(version.plan).find((each) => each.key === key)
  if (found === undefined) throw new Error(`No Workout ${key}.`)
  return found.workout
}

// The first Week's Thursday ride, moved to the Friday, which breaks no rule.
const moveRide = (version: SeasonPlanVersion) => ({
  id: 'move-ride',
  changes: [
    {
      before: '2027-01-07/0',
      after: { ...workoutAt(version, '2027-01-07/0'), date: '2027-01-08' },
    },
  ],
  reasons: [],
})

describe('a Proposal', () => {
  it('once approved, makes the next Version with exactly its changes, and approving it again changes nothing', async () => {
    const { ports, versions, approved } = inMemory()
    const [first] = versions
    if (first === undefined) throw new Error('No Version.')
    await draftProposal(ports, moveRide(first))

    expect(await approveProposal(ports, 'move-ride')).toEqual({
      status: 'accepted',
    })
    expect(await approveProposal(ports, 'move-ride')).toEqual({
      status: 'accepted',
    })
    const made = versions[1]
    expect(versions).toHaveLength(2)
    expect(approved.at(-1)).toBe(made?.id)
    expect(made?.basedOnId).toBe('first')
    const keysOf = (version?: SeasonPlanVersion) =>
      keyedWorkoutsOf(version?.plan ?? first.plan).map(({ key }) => key)
    expect(keysOf(made)).toEqual(
      keysOf(first)
        .map((key) => (key === '2027-01-07/0' ? '2027-01-08/0' : key))
        .toSorted()
    )
  })

  it('is refused, never applied, once another Version was approved after it was drafted', async () => {
    const { ports, versions, approved } = inMemory()
    const [first] = versions
    if (first === undefined) throw new Error('No Version.')
    await draftProposal(ports, moveRide(first))
    versions.push({ ...first, id: 'second', basedOnId: 'first' })
    approved.push('second')

    const answer = await approveProposal(ports, 'move-ride')

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'proposal moved on',
    })
    expect(versions).toHaveLength(2)
  })

  it('declined leaves the Season Plan as it is, and can no longer be approved', async () => {
    const { ports, versions, approved } = inMemory()
    const [first] = versions
    if (first === undefined) throw new Error('No Version.')
    await draftProposal(ports, moveRide(first))

    await declineProposal(ports, 'move-ride')
    const answer = await approveProposal(ports, 'move-ride')

    expect(answer).toMatchObject({ reason: 'proposal declined' })
    expect(versions).toHaveLength(1)
    expect(approved).toEqual(['first'])
  })

  it('that the Training Engine rejects is never offered', async () => {
    const { ports, versions, proposals } = inMemory()
    const [first] = versions
    if (first === undefined) throw new Error('No Version.')
    const hard = workoutAt(first, '2027-01-05/0')

    // The Monday after the long run, the day before the next hard session.
    const drafted = await draftProposal(ports, {
      id: 'hard-on-monday',
      changes: [
        { before: '2027-01-05/0', after: { ...hard, date: '2027-01-11' } },
      ],
      reasons: [],
    })

    expect(drafted).toMatchObject({
      status: 'rejected',
      violations: expect.arrayContaining([
        { code: 'hard-days-together', date: '2027-01-11' },
      ]),
    })
    expect(proposals).toEqual([])
  })
})
