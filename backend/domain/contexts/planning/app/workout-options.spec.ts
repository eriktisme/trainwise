import { describe, expect, it } from 'vitest'

import { type PlanInput, planSeason } from '@/domain/engine'
import { input } from '@/domain/engine/examples'
import { SCENARIOS } from '@/domain/engine/golden/scenarios'

import type { Proposal, ProposalAnswer } from '../domain/proposal'
import type { SeasonPlanVersion } from '../domain/season-plan'
import { keyedWorkoutsOf } from '../domain/workouts'
import type { ProposalPorts } from './ports'
import { approveProposal } from './proposals'
import {
  applyWorkoutOption,
  chooseWorkoutOption,
  loadedPlan,
  optionsOfPlan,
  undoWorkoutChange,
  workoutOptions,
} from './workout-options'

import { NO_DECLINES } from '@/tests/declines'

// The plan's first Monday, so its first two Weeks are open but for today.
const TODAY = '2027-01-04'

const inMemory = (planned: PlanInput = input(), today = TODAY) => {
  const first: SeasonPlanVersion = {
    id: 'first',
    basedOnId: null,
    engineVersion: '1.5.0',
    input: planned,
    plan: planSeason(planned),
    draftedAt: new Date(0),
  }
  const versions = [first]
  const approved = ['first']
  const proposals: (Proposal & { answer: ProposalAnswer | null })[] = []
  const at = { done: false }
  const ports: ProposalPorts = {
    inputFor: async () => planned,
    now: () => new Date(`${today}T08:00:00Z`),
    today: async () => today,
    todayDone: async () => at.done,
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
      waiting: async (id) =>
        proposals.filter((p) => p.draftedAgainstId === id && !p.answer),
      answer: async (id, answer) => {
        const found = proposals.find((each) => each.id === id)
        if (found !== undefined) found.answer = answer
      },
    },
  }
  return { ports, proposals, at, versions }
}

// Keys stand in for IDs, so a test names a Workout by its day and place.
const idOf = (key: string) => key

const choiceOf = (
  key: string,
  option: Awaited<ReturnType<typeof workoutOptions>>[number]['options'][number],
  proposalId = `${key} ${option.kind} ${option.workout.date}`
) => ({
  proposalId,
  workoutId: key,
  kind: option.kind,
  date: option.workout.date,
  swapWith: option.swapWith,
})

describe('choosing a Workout Option', () => {
  it('drafts a Proposal for every option offered, changing only its Workouts, for the days to the end of next Week', async () => {
    const { ports, proposals } = inMemory()
    const offered = await workoutOptions(ports)

    const answers = await Promise.all(
      offered.flatMap(({ key, options }) =>
        options
          .filter(({ violations }) => violations.length === 0)
          .map((option) =>
            chooseWorkoutOption(ports, idOf, choiceOf(key, option))
          )
      )
    )

    const days = offered.map(({ key }) => key.slice(0, 10))
    expect(days.every((day) => day > TODAY && day <= '2027-01-17')).toBe(true)
    expect(new Set(days).size).toBeGreaterThan(5)
    expect(answers.length).toBeGreaterThan(20)
    expect(answers.every(({ status }) => status === 'accepted')).toBe(true)
    const swap = proposals.find(({ id }) => id.includes('swap'))
    expect(swap?.changes.map(({ before }) => before)).toEqual([
      swap?.id.split(' ')[0],
      expect.any(String),
    ])
    expect(
      proposals
        .filter(({ id }) => !id.includes('swap'))
        .every(({ changes }) => changes.length === 1)
    ).toBe(true)
  })

  it('refuses an option left out, a swap with another Workout than offered, and a Workout not in the plan', async () => {
    const { ports, proposals } = inMemory()
    const [first] = await workoutOptions(ports)
    const leftOut = first?.options.find(({ violations }) => violations.length)
    const swap = first?.options.find(({ kind }) => kind === 'swap')
    if (first === undefined || leftOut === undefined || swap === undefined)
      throw new Error('The first Workout has no option left out or swap.')

    const answers = [
      await chooseWorkoutOption(ports, idOf, choiceOf(first.key, leftOut)),
      await chooseWorkoutOption(ports, idOf, {
        ...choiceOf(first.key, swap),
        swapWith: first.key,
      }),
      await chooseWorkoutOption(ports, idOf, {
        ...choiceOf(first.key, swap),
        workoutId: '2027-01-05/9',
      }),
    ]

    expect(
      answers.map((answer) => 'reason' in answer && answer.reason)
    ).toEqual(['option not offered', 'option not offered', 'workout not found'])
    expect(proposals).toEqual([])
  })

  it('refuses an option as too late when its day begins while it is drafted', async () => {
    const { ports, proposals } = inMemory()
    const offered = await workoutOptions(ports)
    const tomorrow = offered.find(({ key }) => key.startsWith('2027-01-05'))
    const option = tomorrow?.options.find(
      ({ violations }) => !violations.length
    )
    if (tomorrow === undefined || option === undefined)
      throw new Error('Tomorrow has no option offered.')
    // Midnight passes between checking the option and drafting its Proposal, and the new day's Workout is done.
    const days = [TODAY, '2027-01-05']
    const turning = {
      ...ports,
      today: async () => days.shift() ?? '2027-01-05',
      todayDone: async () => true,
    }

    const answer = await chooseWorkoutOption(
      turning,
      idOf,
      choiceOf(tomorrow.key, option)
    )

    expect('reason' in answer && answer.reason).toBe('proposal too late')
    expect(proposals).toEqual([])
  })

  it('moves today’s Workout to a later day only until an Activity stands in for one of today’s', async () => {
    const memory = inMemory(input(), '2027-01-06')
    const { at } = memory
    // Friday becomes a training day, so Wednesday's easy run has a day to move to.
    const days = input().availability.preferredDays
    const friday = input({
      availability: {
        ...input().availability,
        preferredDays: [...days, { day: 'friday', times: ['morning'] }],
      },
    })
    const ports = { ...memory.ports, inputFor: async () => friday }
    const offered = await workoutOptions(ports)
    const today = offered.find(({ key }) => key.startsWith('2027-01-06'))
    const move = today?.options.find(({ violations }) => !violations.length)
    if (today === undefined || move === undefined)
      throw new Error('Today’s Workout has no move offered.')
    const choice = choiceOf(today.key, move)
    await chooseWorkoutOption(ports, idOf, choice)

    at.done = true
    const later = await workoutOptions(ports)
    const refused = [
      await chooseWorkoutOption(ports, idOf, choiceOf(today.key, move, 'b')),
      await approveProposal(ports, choice.proposalId),
    ]
    at.done = false

    expect(today.options.map(({ kind }) => kind)).not.toContain('swap')
    expect(later.some(({ key }) => key === today.key)).toBe(false)
    expect(
      refused.map((answer) => 'reason' in answer && answer.reason)
    ).toEqual(['proposal too late', 'proposal too late'])
    expect(await approveProposal(ports, choice.proposalId)).toEqual({
      status: 'accepted',
    })
  })

  it('accepts the same choice again once its Proposal moved the Workout, drafting nothing more', async () => {
    const { ports, proposals } = inMemory()
    const [first] = await workoutOptions(ports)
    const swap = first?.options.find(
      ({ kind, violations }) => kind === 'swap' && violations.length === 0
    )
    if (first === undefined || swap === undefined)
      throw new Error('The first Workout has no swap offered.')
    const choice = choiceOf(first.key, swap)
    await chooseWorkoutOption(ports, idOf, choice)
    await approveProposal(ports, choice.proposalId)

    expect(await chooseWorkoutOption(ports, idOf, choice)).toEqual({
      status: 'accepted',
    })
    expect(proposals).toHaveLength(1)
  })

  it('marks an option the Coach chose as the Coach’s, so the Athlete is never told they chose it', async () => {
    const { ports, proposals } = inMemory()
    const [first] = await workoutOptions(ports)
    const swap = first?.options.find(
      ({ kind, violations }) => kind === 'swap' && violations.length === 0
    )
    if (first === undefined || swap === undefined)
      throw new Error('The first Workout has no swap offered.')
    const choice = choiceOf(first.key, swap)
    await chooseWorkoutOption(ports, idOf, { ...choice, byCoach: true })
    await chooseWorkoutOption(ports, idOf, { ...choice, proposalId: 'own' })

    expect(
      proposals.map(({ reasons }) => reasons.at(-1)?.params.by ?? 'athlete')
    ).toEqual(['coach', 'athlete'])
  })

  it('eases a Workout whose lower load leaves next Week ramping too fast, trimming next Week too', async () => {
    // Time-crunched restarts from little, so its second Week is the busiest yet.
    const crunched = SCENARIOS['time-crunched'] as PlanInput
    const { ports, proposals } = inMemory(crunched, '2027-01-10')
    const offered = await workoutOptions(ports)
    const saturday = offered.find(({ key }) => key.startsWith('2027-01-16'))
    const ease = saturday?.options.find(({ kind }) => kind === 'ease')
    if (saturday === undefined || ease === undefined)
      throw new Error('Saturday has no easier option.')

    const answer = await chooseWorkoutOption(
      ports,
      idOf,
      choiceOf(saturday.key, ease)
    )

    expect(ease.violations).toEqual([])
    expect(answer).toEqual({ status: 'accepted' })
    const [chosen, trimmed] = proposals[0]?.changes ?? []
    expect(chosen?.before).toBe(saturday.key)
    expect((trimmed?.after?.date ?? '') > '2027-01-17').toBe(true)
    expect(trimmed?.after?.reasons.map(({ code }) => code)).toContain(
      'builds-back'
    )
  })

  it('moves a Workout into time off only once the Athlete says they can train that day, taking it out of the time off on approval', async () => {
    // Friday is free to train on, but travel covers Friday and Saturday.
    const days = input().availability.preferredDays
    const travelling = input({
      availability: {
        ...input().availability,
        preferredDays: [...days, { day: 'friday', times: ['morning'] }],
      },
      interruptions: [
        {
          id: 'travel',
          type: 'travel',
          startsOn: '2027-01-08',
          endsOn: '2027-01-09',
          restriction: null,
        },
      ],
    })
    const taken: unknown[] = []
    const atApproval: unknown[] = []
    const memory = inMemory()
    const ports: ProposalPorts = {
      ...memory.ports,
      seasonPlans: {
        ...memory.ports.seasonPlans,
        approve: async (id) => {
          atApproval.push(taken.length, memory.proposals[0]?.answer)
          await memory.ports.seasonPlans.approve(id)
        },
      },
      inputFor: async () => travelling,
      takeDayOutOfInterruption: async (change) => {
        taken.push(change)
      },
    }
    const wednesday = (await workoutOptions(ports, '2027-01-08')).find(
      ({ key }) => key.startsWith('2027-01-06')
    )
    const move = wednesday?.options.find(
      ({ kind, workout }) => kind === 'move' && workout.date === '2027-01-08'
    )
    if (wednesday === undefined || move === undefined)
      throw new Error('Wednesday has no move to Friday.')
    const choice = choiceOf(wednesday.key, move)

    const refused = await chooseWorkoutOption(ports, idOf, choice)
    const drafted = await chooseWorkoutOption(ports, idOf, {
      ...choice,
      outOfInterruption: true,
    })
    const approved = await approveProposal(ports, choice.proposalId)

    expect(move.violations).toEqual([])
    expect('reason' in refused && refused.reason).toBe('option not offered')
    expect([drafted, approved]).toEqual([
      { status: 'accepted' },
      { status: 'accepted' },
    ])
    expect(memory.proposals[0]?.reasons[0]).toEqual({
      code: 'out-of-interruption',
      params: { interruption: 'travel', day: '2027-01-08' },
    })
    expect(taken).toEqual([
      expect.objectContaining({ id: 'travel', day: '2027-01-08' }),
    ])
    // Pain is offered again as the Version is approved, so it must see the day out of the time off and this one answered.
    expect(atApproval).toEqual([1, 'approved'])
  })
})

describe('changing a Workout by hand', () => {
  const byHand = async (ports: ProposalPorts) => {
    const loaded = await loadedPlan(ports)
    return loaded === null ? [] : optionsOfPlan(loaded, true)
  }
  const days = (plan: SeasonPlanVersion['plan']) =>
    keyedWorkoutsOf(plan).map(({ workout }) =>
      workout.kind === 'goal-event'
        ? workout.date
        : `${workout.date} ${workout.template}`
    )

  it('applies a swap at once with no Proposal to accept, keeps it as the Athlete’s own, and Undo puts both back', async () => {
    const { ports, proposals, versions } = inMemory()
    const offered = await byHand(ports)
    const [key, swap] =
      offered.flatMap(({ key: each, options }) =>
        options
          .filter(
            ({ kind, violations }) => kind === 'swap' && !violations.length
          )
          .map((option) => [each, option] as const)
      )[0] ?? []
    if (key === undefined || swap === undefined)
      throw new Error('No swap is offered by hand.')
    const before = days(versions[0]?.plan ?? planSeason(input()))

    const applied = await applyWorkoutOption(ports, idOf, {
      changeId: 'change',
      workoutId: key,
      kind: 'swap',
      date: swap.workout.date,
      swapWith: swap.swapWith,
    })
    const swapped = days(
      (await ports.seasonPlans.current())?.plan ?? planSeason(input())
    )
    const undone = await undoWorkoutChange(ports, {
      id: 'undo',
      changeId: 'change',
    })

    expect([applied, undone]).toEqual([
      { status: 'accepted' },
      { status: 'accepted' },
    ])
    expect(swapped).not.toEqual(before)
    expect(proposals.map(({ answer }) => answer)).toEqual([
      'approved',
      'approved',
    ])
    expect(proposals[0]?.reasons).toEqual([
      expect.objectContaining({
        code: 'swapped',
        params: expect.objectContaining({ by: 'athlete' }),
      }),
    ])
    expect(
      days((await ports.seasonPlans.current())?.plan ?? planSeason(input()))
    ).toEqual(before)
  })

  it('puts back a move the plan as it is now refuses, naming the rule, and undoes nothing a newer plan replaced', async () => {
    // Friday becomes a training day, so a Workout has an empty day to move to.
    const preferred = input().availability.preferredDays
    const withFriday = (on: boolean) =>
      input({
        availability: {
          ...input().availability,
          preferredDays: on
            ? [...preferred, { day: 'friday', times: ['morning'] }]
            : preferred,
        },
      })
    const memory = inMemory()
    const ports = { ...memory.ports, inputFor: async () => withFriday(true) }
    const [key, move] =
      (await byHand(ports)).flatMap(({ key: each, options }) =>
        options
          .filter(
            ({ kind, violations }) => kind === 'move' && !violations.length
          )
          .map((option) => [each, option] as const)
      )[0] ?? []
    if (key === undefined || move === undefined)
      throw new Error('No move is offered by hand.')
    const change = {
      changeId: 'change',
      workoutId: key,
      kind: 'move' as const,
      date: move.workout.date,
      swapWith: null,
    }

    // Since the phone checked it, the Athlete stopped training on Fridays.
    const answer = await applyWorkoutOption(
      { ...ports, inputFor: async () => withFriday(false) },
      idOf,
      change
    )
    const made = await applyWorkoutOption(ports, idOf, {
      ...change,
      changeId: 'made',
    })
    // A Draft accepted since plans the season again, without the move.
    await ports.seasonPlans.add({
      ...(memory.versions[0] as SeasonPlanVersion),
      id: 'redrafted',
    })
    await ports.seasonPlans.approve('redrafted')
    const stale = await undoWorkoutChange(ports, {
      id: 'undo',
      changeId: 'made',
    })

    expect(answer).toEqual({
      status: 'refused',
      reason: 'change not made',
      message: expect.stringContaining('Friday is one of your rest days.'),
    })
    expect(made).toEqual({ status: 'accepted' })
    expect('reason' in stale && stale.reason).toBe('change not undone')
  })
})
