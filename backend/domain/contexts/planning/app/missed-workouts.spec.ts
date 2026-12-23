import { describe, expect, it } from 'vitest'

import { type PlanInput, planSeason } from '@/domain/engine'
import { SCENARIOS } from '@/domain/engine/golden/scenarios'

import type { Proposal, ProposalAnswer } from '../domain/proposal'
import { keyedWorkoutsOf } from '../domain/workouts'
import type { SeasonPlanVersion } from '../domain/season-plan'
import {
  answerMissedWorkouts,
  answerOpenMissedWorkouts,
} from './missed-workouts'
import type { MissedWorkoutPorts } from './ports'
import { approveProposal } from './proposals'

import { NO_DECLINES } from '@/tests/declines'

// Its second Week: an easy ride on Tuesday, a tempo run on Wednesday, and Friday's easy run after.
// Its runs are left out, so its long run leaves that easy run room for the missed one.
const { recentRuns: _runs, ...twoEvent } = SCENARIOS['two-event'] as PlanInput
const TUESDAY = 'id-2027-01-12/0'
const WEDNESDAY = 'id-2027-01-13/0'

const inMemory = (missed: string[], input = twoEvent) => {
  const at = {
    version: 'first',
    today: '2027-01-14',
    draftFails: false,
    prepares: true,
  }
  let reads = 0
  const first: SeasonPlanVersion = {
    id: 'first',
    basedOnId: null,
    engineVersion: '1.8.0',
    input,
    plan: planSeason(input),
    draftedAt: new Date(0),
  }
  const noted = new Map<string, readonly unknown[]>()
  const stored: (Proposal & { answer: ProposalAnswer | null })[] = []
  const ports: MissedWorkoutPorts = {
    // With `draftFails`, `draftProposal` finds no Availability, after the engine resolved.
    inputFor: async () => (at.draftFails && ++reads % 2 === 0 ? null : input),
    now: () => new Date('2027-01-14T08:00:00Z'),
    today: async () => at.today,
    todayDone: async () => false,
    setHoursPerWeek: async () => {},
    takeDayOutOfInterruption: async () => {},
    seasonPlans: {
      lock: async () => {},
      ...NO_DECLINES,
      find: async () => first,
      current: async () => ({ ...first, id: at.version }),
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
    missedWorkouts: async () =>
      missed.map((workoutId) => ({
        workoutId,
        date: workoutId.slice(3, 13),
        reasons: noted.get(workoutId) ?? [],
      })),
    noteMissed: async (workoutId, reasons) => {
      noted.set(workoutId, reasons)
    },
    workoutIdOf: (key) => `id-${key}`,
    preparesProposals: async () => at.prepares,
  }
  return { ports, stored, missed, at, noted }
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

  it('leave a missed mobility session alone, drafting no Resolution for it', async () => {
    const input: PlanInput = {
      ...twoEvent,
      sports: ['running', 'cycling', 'strength', 'mobility'],
    }
    const mobility = keyedWorkoutsOf(planSeason(input)).find(
      ({ workout }) => workout.kind === 'mobility'
    )
    const { ports, stored, noted } = inMemory([`id-${mobility?.key}`], input)

    const answer = await answerMissedWorkouts(ports, {
      id: 'a',
      day: mobility?.workout.date ?? '',
    })

    expect(answer.proposal).toEqual({ status: 'nothing missed' })
    expect(stored).toEqual([])
    expect(noted.size).toBe(0)
  })

  it('draft nothing while the Athlete turned off preparing Proposals', async () => {
    const { ports, stored, at, noted } = inMemory([TUESDAY, WEDNESDAY])
    at.prepares = false

    const off = await answerOpenMissedWorkouts(ports, { id: 'a' })

    expect(off.map(({ proposal }) => proposal.status)).toEqual([
      'not preparing',
    ])
    expect(stored).toHaveLength(0)
    expect(noted.size).toBe(0)
  })

  it('withdraw a stale Proposal while the Athlete turned off preparing Proposals', async () => {
    const { ports, stored, missed, at } = inMemory([TUESDAY, WEDNESDAY])
    await answerMissedWorkouts(ports, { id: 'a', day: '2027-01-12' })
    at.prepares = false
    missed.splice(0, 1)

    const result = await answerMissedWorkouts(ports, {
      id: 'b',
      day: '2027-01-12',
    })

    expect(result).toEqual({
      withdrawn: 1,
      proposal: { status: 'not preparing' },
    })
    expect(stored.map(({ id, answer }) => [id, answer])).toEqual([
      ['a', 'withdrawn'],
    ])
    expect(await approveProposal(ports, 'a')).toMatchObject({
      status: 'refused',
    })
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

  it('quietly get `skipped` when none of them changes the plan, and are not answered again', async () => {
    const { ports, stored, noted } = inMemory([TUESDAY])

    const answer = await answerMissedWorkouts(ports, {
      id: 'a',
      day: '2027-01-12',
    })
    const again = await answerMissedWorkouts(ports, {
      id: 'b',
      day: '2027-01-12',
    })

    expect(answer.proposal).toEqual({ status: 'skipped' })
    expect(again.proposal).toEqual({ status: 'nothing missed' })
    expect(stored).toEqual([])
    expect(noted.get(TUESDAY)).toEqual([
      { code: 'skipped', params: { why: 'not-made-up' } },
    ])
  })

  it('are answered again against a Version approved since, and once a day the waiting Proposal changes has begun', async () => {
    const { ports, stored, at } = inMemory([TUESDAY, WEDNESDAY])
    await answerMissedWorkouts(ports, { id: 'a', day: '2027-01-12' })

    at.version = 'second'
    const approved = await answerOpenMissedWorkouts(ports, { id: 'approval' })
    at.today = '2027-01-15'
    const begun = await answerMissedWorkouts(ports, {
      id: 'c',
      day: '2027-01-12',
    })

    expect(approved).toEqual([
      { withdrawn: 1, proposal: { status: 'drafted' } },
    ])
    expect(
      stored.map(({ draftedAgainstId, answer }) => [draftedAgainstId, answer])
    ).toEqual([
      ['first', 'withdrawn'],
      ['second', 'withdrawn'],
    ])
    expect(begun).toEqual({ withdrawn: 1, proposal: { status: 'skipped' } })
  })

  it('keep the waiting Proposal when its replacement could not be drafted', async () => {
    const { ports, stored, missed, at } = inMemory([TUESDAY, WEDNESDAY])
    await answerMissedWorkouts(ports, { id: 'a', day: '2027-01-12' })

    missed.splice(0, 1)
    at.draftFails = true
    const answer = await answerMissedWorkouts(ports, {
      id: 'b',
      day: '2027-01-12',
    })

    expect(answer.withdrawn).toBe(0)
    expect(stored.map(({ answer: given }) => given)).toEqual([null])
  })
})
