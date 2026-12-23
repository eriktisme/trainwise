import { describe, expect, it } from 'vitest'

import {
  type PlanInput,
  planScenario,
  planSeason,
  PROPOSAL_REASONS,
} from '@/domain/engine'
import { SCENARIOS } from '@/domain/engine/golden/scenarios'
import { whatIfsFor } from '@/domain/engine/golden/what-ifs'

import type { Proposal, ProposalAnswer } from '../domain/proposal'
import type { SeasonPlanVersion } from '../domain/season-plan'
import { approveProposal } from './proposals'
import {
  exploreScenario,
  proposeScenario,
  type ScenarioPorts,
  scenarioReason,
} from './scenarios'

import { NO_DECLINES } from '@/tests/declines'

// A Synthetic Athlete on the first day of their approved Season Plan.
const inMemory = (input: PlanInput) => {
  const versions: SeasonPlanVersion[] = [
    {
      id: 'current',
      basedOnId: null,
      engineVersion: '1.20.0',
      input,
      plan: planSeason(input),
      draftedAt: new Date(0),
    },
  ]
  const approved = ['current']
  const proposals: (Proposal & { answer: ProposalAnswer | null })[] = []
  const ports: ScenarioPorts = {
    inputFor: async () => input,
    now: () => new Date(`${input.startsOn}T08:00:00Z`),
    today: async () => input.startsOn,
    todayDone: async () => false,
    setHoursPerWeek: async () => {},
    takeDayOutOfInterruption: async () => {},
    sourcesFor: async () => ({
      thresholds: [],
      weightKilograms: null,
      activities: [],
      plan: null,
      planned: [],
      judgedWeeks: [],
      done: new Set(),
    }),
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
      waiting: async () => proposals.filter(({ answer }) => answer === null),
      answer: async (id, answer) => {
        const found = proposals.find((each) => each.id === id)
        if (found !== undefined) found.answer = answer
      },
    },
  }
  return { ports, versions, approved, proposals }
}

// Only what-ifs the engine plans, such as no Strength Focus for an Athlete without strength; the golden what-ifs pin each refusal.
const explorations = Object.entries(SCENARIOS).flatMap(([key, input]) => {
  const plan = planSeason(input)
  return whatIfsFor(input)
    .filter(
      (change) =>
        !('refused' in planScenario(input, change, plan, input.startsOn))
    )
    .map((change) => [key, change.kind, input, change] as const)
})

describe('a Scenario', () => {
  it.each(explorations)(
    'is explored for %s under %s, and the Season Plan, its inputs and its Proposals stay as they were',
    async (_, __, input, change) => {
      const before = structuredClone(input)
      const { ports, versions, approved, proposals } = inMemory(input)

      const explored = await exploreScenario(ports, change)

      expect(
        explored.status === 'explored' &&
          explored.weeks.some(({ changed }) => changed)
      ).toBe(true)
      expect(input).toEqual(before)
      expect(versions).toHaveLength(1)
      expect(approved).toEqual(['current'])
      expect(proposals).toEqual([])
    }
  )

  it('can propose a missed week in a plan that started midweek', async () => {
    const { ports } = inMemory({
      ...(SCENARIOS['two-event'] as PlanInput),
      startsOn: '2027-01-06',
    })

    const explored = await exploreScenario(ports, {
      kind: 'miss-week',
      weekOf: '2027-01-11',
    })

    expect(explored).toMatchObject({ proposal: { status: 'possible' } })
  })

  it('made a Proposal and approved, gives exactly the plan it showed', async () => {
    const input = SCENARIOS.novice as PlanInput
    const { ports, versions } = inMemory(input)
    const change = whatIfsFor(input).find(({ kind }) => kind === 'miss-week')
    if (change === undefined) throw new Error('No week to miss.')
    const explored = await exploreScenario(ports, change)
    if (explored.status !== 'explored') throw new Error(explored.reason.code)

    expect(explored.proposal).toEqual({ status: 'possible' })
    expect(await proposeScenario(ports, { id: 'what-if', change })).toEqual({
      status: 'drafted',
    })
    expect(await approveProposal(ports, 'what-if')).toEqual({
      status: 'accepted',
    })
    expect(versions.at(-1)?.plan).toEqual(explored.plan)
    expect(explored.plan).not.toEqual(versions[0]?.plan)
  })
})

describe('the reason a Proposal from a Scenario carries', () => {
  it('has a meaning for every param of every what-if, so the Coach can read it', () => {
    const { params } = PROPOSAL_REASONS.scenario
    const unread = Object.values(SCENARIOS)
      .flatMap(whatIfsFor)
      .flatMap((change) => Object.keys(scenarioReason(change).params))
      .filter((param) => !(params as readonly string[]).includes(param))

    expect([...new Set(unread)]).toEqual([])
  })
})
