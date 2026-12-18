import { describe, expect, it } from 'vitest'

import { type PlanInput, planSeason, type Workout } from '@/domain/engine'
import { input, interruption } from '@/domain/engine/examples'

import type { Proposal, ProposalAnswer } from '../domain/proposal'
import type { SeasonPlanVersion } from '../domain/season-plan'
import { keyedWorkoutsOf } from '../domain/workouts'
import type { ProposalPorts } from './ports'
import {
  approveProposal,
  declineProposal,
  draftProposal,
  draftTestProposal,
  planTestWorkoutToday,
  waitingProposals,
} from './proposals'

import { NO_DECLINES } from '@/tests/declines'

// A plan made before the Athlete added Friday to their days, so a ride can move there.
const withFriday = (overrides: Partial<PlanInput> = {}): PlanInput => {
  const { availability } = input()
  return input({
    availability: {
      ...availability,
      preferredDays: [
        ...availability.preferredDays,
        { day: 'friday', times: ['morning'] },
      ],
    },
    ...overrides,
  })
}

const inMemory = (start: PlanInput = withFriday()) => {
  const plan = planSeason(input())
  const first: SeasonPlanVersion = {
    id: 'first',
    basedOnId: null,
    // Older than the engine now, as a Version approved before an upgrade is.
    engineVersion: '0.0.0',
    input: start,
    plan,
    draftedAt: new Date(0),
  }
  const versions = [first]
  const approved = ['first']
  const proposals: (Proposal & { answer: ProposalAnswer | null })[] = []
  // What the Athlete's inputs are now, which a test changes as the Athlete would.
  const inputs: { now: PlanInput } = { now: start }
  const days = { today: '2027-01-04' }
  const ports: ProposalPorts = {
    inputFor: async () => inputs.now,
    now: () => new Date('2027-01-04T08:00:00Z'),
    today: async () => days.today,
    todayDone: async () => false,
    setHoursPerWeek: async () => {},
    takeDayOutOfInterruption: async () => {},
    seasonPlans: {
      lock: async () => {},
      ...NO_DECLINES,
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
      waiting: async (draftedAgainstId) =>
        proposals.filter(
          (each) =>
            each.draftedAgainstId === draftedAgainstId && each.answer === null
        ),
      answer: async (id, answer) => {
        const found = proposals.find((each) => each.id === id)
        if (found !== undefined) found.answer = answer
      },
    },
  }
  return { ports, first, versions, approved, proposals, inputs, days }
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
    const { ports, first, versions, approved } = inMemory()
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
    expect(made?.engineVersion).toBe(first.engineVersion)
    const keysOf = (version?: SeasonPlanVersion) =>
      keyedWorkoutsOf(version?.plan ?? first.plan).map(({ key }) => key)
    expect(keysOf(made)).toEqual(
      keysOf(first)
        .map((key) => (key === '2027-01-07/0' ? '2027-01-08/0' : key))
        .toSorted()
    )
  })

  it('is refused, never applied, once another Version was approved after it was drafted, or once its day has begun', async () => {
    const { ports, first, versions, approved } = inMemory()
    await draftProposal(ports, moveRide(first))
    versions.push({ ...first, id: 'second', basedOnId: 'first' })
    approved.push('second')
    const late = inMemory()
    await draftProposal(late.ports, moveRide(late.first))
    // The Friday it moves to, which may already be done.
    late.days.today = '2027-01-08'

    const answer = await approveProposal(ports, 'move-ride')

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'proposal moved on',
    })
    expect(versions).toHaveLength(2)
    expect(await approveProposal(late.ports, 'move-ride')).toMatchObject({
      reason: 'proposal too late',
    })
  })

  it('declined leaves the Season Plan as it is, and can no longer be approved', async () => {
    const { ports, first, versions, approved } = inMemory()
    await draftProposal(ports, moveRide(first))

    await declineProposal(ports, 'move-ride')
    const answer = await approveProposal(ports, 'move-ride')

    expect(answer).toMatchObject({ reason: 'proposal declined' })
    expect(versions).toHaveLength(1)
    expect(approved).toEqual(['first'])
  })

  it('that the Training Engine rejects is never offered', async () => {
    const { ports, first, proposals } = inMemory()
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

  it('is checked against the inputs as they are now, such as time off reported since the plan was approved', async () => {
    const { ports, first, proposals, inputs } = inMemory()
    await draftProposal(ports, { ...moveRide(first), id: 'offered' })
    expect(await waitingProposals(ports)).toMatchObject([
      { changes: [{ after: { key: '2027-01-08/0' } }] },
    ])
    proposals.length = 0
    inputs.now = withFriday({
      interruptions: [
        interruption({ startsOn: '2027-01-08', endsOn: '2027-01-08' }),
      ],
    })

    const drafted = await draftProposal(ports, moveRide(first))

    expect(drafted).toMatchObject({
      status: 'rejected',
      violations: [{ code: 'interruption', date: '2027-01-08' }],
    })
    expect(proposals).toEqual([])
    // One drafted before the time off is no longer offered either.
    await draftProposal(
      { ...ports, inputFor: async () => withFriday() },
      moveRide(first)
    )
    expect(await waitingProposals(ports)).toEqual([])
  })

  it('once approved after the inputs changed, drafts the plan again on top of it, so the change is never lost', async () => {
    const { ports, first, versions, inputs } = inMemory()
    await draftProposal(ports, moveRide(first))
    inputs.now = withFriday({
      interruptions: [
        interruption({ startsOn: '2027-03-01', endsOn: '2027-03-07' }),
      ],
    })

    await approveProposal(ports, 'move-ride')

    const [, made, redrafted] = versions
    expect(redrafted).toMatchObject({
      basedOnId: made?.id,
      input: inputs.now,
    })
  })

  it('once approved, taking a day out of time off it moves a Workout onto, drafts nothing more, since its changes already plan that day', async () => {
    const travel = interruption({
      id: 'travel',
      type: 'travel',
      startsOn: '2027-01-08',
      endsOn: '2027-01-08',
    })
    const { ports, first, versions } = inMemory(
      withFriday({ interruptions: [travel] })
    )
    await draftProposal(ports, {
      ...moveRide(first),
      reasons: [
        {
          code: 'out-of-interruption',
          params: { interruption: 'travel', day: '2027-01-08' },
        },
      ],
    })

    await approveProposal(ports, 'move-ride')

    expect(versions.map(({ basedOnId }) => basedOnId)).toEqual([null, 'first'])
  })

  it('is never offered when larger than the phone takes, or when it reaches a day that has begun', async () => {
    const { ports, first, proposals } = inMemory()
    const ride = workoutAt(first, '2027-01-07/0')

    const tooMany = await draftProposal(ports, {
      id: 'too-many',
      changes: Array.from({ length: 101 }, () => ({
        before: null,
        after: ride,
      })),
      reasons: [],
    })
    const past = await draftProposal(ports, {
      id: 'past',
      changes: [{ before: null, after: { ...ride, date: '2027-01-04' } }],
      reasons: [],
    })

    expect(tooMany).toMatchObject({ reason: 'too large' })
    expect(past).toMatchObject({ reason: 'day begun' })
    expect(proposals).toEqual([])
  })

  it('drafted for the app’s flows, is found again when its Command is sent again, though no easy Workout is left', async () => {
    const { ports, proposals, days } = inMemory()

    const first = await draftTestProposal(ports, 'test')
    days.today = '2099-01-01'
    const again = await draftTestProposal(ports, 'test')

    expect([first, again]).toEqual([
      { status: 'drafted' },
      { status: 'drafted' },
    ])
    expect(proposals).toHaveLength(1)
  })

  it('for the app’s flows, moves the next run or ride to a today without one, once', async () => {
    const { ports, first, versions, approved } = inMemory()
    const runsAndRidesToday = () =>
      keyedWorkoutsOf(
        versions.find(({ id }) => id === approved.at(-1))?.plan ?? first.plan
      ).filter(
        ({ workout }) =>
          workout.date === '2027-01-04' &&
          workout.kind !== 'strength' &&
          workout.kind !== 'goal-event'
      )
    expect(runsAndRidesToday()).toEqual([])

    await planTestWorkoutToday(ports, 'today')
    await planTestWorkoutToday(ports, 'today')

    expect(runsAndRidesToday()).toHaveLength(1)
    expect(versions).toHaveLength(2)
  })

  it('for the app’s Check-in flow, moves the next hard or long run or ride to a today with only an easy one', async () => {
    const { ports, first, versions, approved, days } = inMemory()
    days.today = '2027-01-06'

    await planTestWorkoutToday(ports, 'today', true)

    const today = keyedWorkoutsOf(
      versions.find(({ id }) => id === approved.at(-1))?.plan ?? first.plan
    ).filter(({ workout }) => workout.date === '2027-01-06')
    expect(today.map(({ workout }) => workout.kind)).toEqual(
      expect.arrayContaining([expect.stringMatching(/^(hard|long)$/)])
    )
  })

  it('for the app’s flows, says when today falls before the plan starts', async () => {
    const { ports, days } = inMemory()
    days.today = '2027-01-01'

    expect(await planTestWorkoutToday(ports, 'today')).toBe(
      'today outside the plan'
    )
  })

  it('for the app’s flows, leaves a waiting Draft in place rather than push it aside', async () => {
    const { ports, first, versions, approved } = inMemory()
    versions.push({ ...first, id: 'draft', basedOnId: 'first' })

    expect(await planTestWorkoutToday(ports, 'today')).toBe('draft waiting')
    expect(versions.at(-1)?.id).toBe('draft')
    expect(approved).toEqual(['first'])
  })
})
