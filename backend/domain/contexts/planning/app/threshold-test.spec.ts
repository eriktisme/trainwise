import { describe, expect, it } from 'vitest'

import { planSeason } from '@/domain/engine'
import { input, THRESHOLDS } from '@/domain/engine/examples'

import type { Proposal, ProposalAnswer } from '../domain/proposal'
import { offerThresholdTests, type ThresholdTestPorts } from './threshold-test'

import { NO_DECLINES } from '@/tests/declines'

// A Sunday in Base, two days before its hard run.
const SUNDAY = '2027-01-10'

const inMemory = () => {
  const version = {
    id: 'first',
    basedOnId: null,
    engineVersion: '1.5.0',
    input: input(),
    plan: planSeason(input()),
    draftedAt: new Date(0),
  }
  const proposals: (Proposal & { answer: ProposalAnswer | null })[] = []
  // The running Threshold was set in November, the cycling one last week.
  let now = SUNDAY
  let draftedAt = new Date(`${SUNDAY}T07:00:00Z`)
  const ports: ThresholdTestPorts = {
    inputFor: async () => input(),
    now: () => new Date(`${SUNDAY}T07:00:00Z`),
    today: async () => now,
    todayDone: async () => false,
    setHoursPerWeek: async () => {},
    takeDayOutOfInterruption: async () => {},
    preparesProposals: async () => true,
    seasonPlans: {
      lock: async () => {},
      ...NO_DECLINES,
      find: async () => version,
      current: async () => version,
      newest: async () => version,
      add: async () => {},
      approve: async () => {},
    },
    proposals: {
      find: async (id) => proposals.find((each) => each.id === id) ?? null,
      add: async (proposal) => {
        proposals.push({
          ...proposal,
          draftedAt,
          answer: null,
        })
      },
      waiting: async () => proposals.filter(({ answer }) => answer === null),
      draftedSince: async () => proposals,
      answer: async (id, answer) => {
        const found = proposals.find((each) => each.id === id)
        if (found !== undefined) found.answer = answer
      },
    },
    thresholdsInput: async (today) => ({
      today,
      thresholds: THRESHOLDS.map((each) => ({
        ...each,
        setOn: each.sport === 'running' ? '2026-11-01' : '2027-01-03',
      })),
      activities: [],
    }),
    thresholdAnswers: async () => [],
    timeZone: async () => 'Pacific/Auckland',
    idOf: (sport, versionId, day) => `${sport}-${versionId}-${day}`,
  }
  return {
    ports,
    proposals,
    setToday: (to: string) => (now = to),
    setDraftedAt: (to: Date) => (draftedAt = to),
  }
}

describe('offering a Threshold Test', () => {
  it('offers a stale Threshold’s test once, and not again once declined', async () => {
    const { ports, proposals } = inMemory()

    const first = await offerThresholdTests(ports, 'ready')
    const again = await offerThresholdTests(ports, 'ready')
    await ports.proposals.answer(proposals[0]?.id ?? '', 'declined', null)
    const declined = await offerThresholdTests(ports, 'ready')

    expect(first.offered).toEqual([
      { sport: 'running', proposal: { status: 'drafted' } },
    ])
    expect(again.offered).toEqual([])
    expect(declined.offered).toEqual([])
    expect(proposals).toHaveLength(1)
  })

  it('withdraws a test left unanswered once its day begins, and offers none again in six weeks', async () => {
    const { ports, proposals, setToday } = inMemory()
    await offerThresholdTests(ports, 'ready')

    // The test was on Tuesday, in place of the hard run.
    setToday('2027-01-12')
    const after = await offerThresholdTests(ports, 'ready')

    expect(after).toEqual({ withdrawn: 1, offered: [] })
    expect(proposals.map(({ answer }) => answer)).toEqual(['withdrawn'])
  })

  it('offers a test again only once six weeks of the Athlete’s own days have passed, though UTC’s date of the offer is a day earlier', async () => {
    const { ports, proposals, setToday, setDraftedAt } = inMemory()
    // 09:00 on Sunday in Auckland, where the Athlete is, still Saturday in UTC.
    setDraftedAt(new Date('2027-01-09T20:00:00Z'))
    await offerThresholdTests(ports, 'ready')
    await ports.proposals.answer(proposals[0]?.id ?? '', 'declined', null)

    setToday('2027-02-20')
    const dayShort = await offerThresholdTests(ports, 'ready')
    setToday('2027-02-21')
    const sixWeeksOn = await offerThresholdTests(ports, 'ready')

    // Cycling's Threshold has gone stale by then too, and was never offered.
    const running = ({ offered }: typeof dayShort) =>
      offered.filter(({ sport }) => sport === 'running')
    expect(running(dayShort)).toEqual([])
    expect(running(sixWeeksOn)).toEqual([
      { sport: 'running', proposal: { status: 'drafted' } },
    ])
  })
})
