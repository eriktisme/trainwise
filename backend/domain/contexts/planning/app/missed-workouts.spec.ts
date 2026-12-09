import { describe, expect, it } from 'vitest'

import { type PlanInput, planSeason } from '@/domain/engine'
import { SCENARIOS } from '@/domain/engine/golden/scenarios'

import type { Proposal, ProposalAnswer } from '../domain/proposal'
import type { SeasonPlanVersion } from '../domain/season-plan'
import { answerMissedWorkouts } from './missed-workouts'
import type { MissedWorkoutPorts } from './ports'
import { approveProposal } from './proposals'

// Its second Week: an easy ride on Tuesday, a tempo run on Wednesday, and Friday's easy run after.
const twoEvent = SCENARIOS['two-event'] as PlanInput
const TUESDAY = 'id-2027-01-12/0'
const WEDNESDAY = 'id-2027-01-13/0'

const inMemory = (missed: string[]) => {
  const first: SeasonPlanVersion = {
    id: 'first',
    basedOnId: null,
    engineVersion: '1.7.0',
    input: twoEvent,
    plan: planSeason(twoEvent),
    draftedAt: new Date(0),
  }
  const stored: (Proposal & { answer: ProposalAnswer | null })[] = []
  const ports: MissedWorkoutPorts = {
    inputFor: async () => twoEvent,
    now: () => new Date('2027-01-14T08:00:00Z'),
    today: async () => '2027-01-14',
    seasonPlans: {
      lock: async () => {},
      find: async () => first,
      current: async () => first,
      newest: async () => first,
      add: async () => {},
      approve: async () => {},
    },
    proposals: {
      find: async (id) => stored.find((each) => each.id === id) ?? null,
      add: async (proposal) => {
        stored.push({ ...proposal, draftedAt: new Date(0), answer: null })
      },
      waiting: async () => stored.filter(({ answer }) => answer === null),
      answer: async (id, answer) => {
        const found = stored.find((each) => each.id === id)
        if (found !== undefined) found.answer = answer
      },
      draftedSince: async () => stored,
    },
    missedWorkouts: async () => missed.map((workoutId) => ({ workoutId })),
    workoutIdOf: (key) => `id-${key}`,
  }
  return { ports, stored, missed }
}

const answered = (proposal: Proposal | undefined) =>
  proposal?.reasons.map(({ params }) => [params.workout, params.resolution])

describe('Missed Workouts', () => {
  it('are answered together in one checked Proposal, each with its Resolution and the Workout it names', async () => {
    const { ports, stored } = inMemory([TUESDAY, WEDNESDAY])

    const answer = await answerMissedWorkouts(ports, {
      id: 'a',
      day: '2027-01-12',
    })

    expect(answer).toEqual({ withdrawn: 0, proposal: { status: 'drafted' } })
    expect(answered(stored[0])).toEqual([
      [TUESDAY, 'skip'],
      [WEDNESDAY, 'replace'],
    ])
    expect(stored[0]?.changes.map(({ before }) => before)).toEqual([
      '2027-01-15/0',
    ])
  })

  it('draft one Proposal for the same event twice, and withdraw it once a Workout it answers is no longer missed', async () => {
    const { ports, stored, missed } = inMemory([TUESDAY, WEDNESDAY])

    await answerMissedWorkouts(ports, { id: 'a', day: '2027-01-12' })
    const again = await answerMissedWorkouts(ports, {
      id: 'a',
      day: '2027-01-12',
    })
    missed.splice(0, 1)
    const unmarked = await answerMissedWorkouts(ports, {
      id: 'b',
      day: '2027-01-12',
    })

    expect(again.proposal).toEqual({ status: 'already offered' })
    expect(unmarked).toEqual({ withdrawn: 1, proposal: { status: 'drafted' } })
    expect(stored.map(({ id, answer }) => [id, answer])).toEqual([
      ['a', 'withdrawn'],
      ['b', null],
    ])
    expect(answered(stored[1])).toEqual([[WEDNESDAY, 'replace']])
    expect(await approveProposal(ports, 'a')).toMatchObject({
      status: 'refused',
      reason: 'proposal moved on',
    })
  })

  it('are never answered again once the Athlete declined the Proposal answering them', async () => {
    const { ports, stored } = inMemory([TUESDAY, WEDNESDAY])

    await answerMissedWorkouts(ports, { id: 'a', day: '2027-01-12' })
    await ports.proposals.answer('a', 'declined', null)
    const later = await answerMissedWorkouts(ports, {
      id: 'b',
      day: '2027-01-13',
    })

    expect(later.proposal).toEqual({ status: 'nothing missed' })
    expect(stored).toHaveLength(1)
  })
})
