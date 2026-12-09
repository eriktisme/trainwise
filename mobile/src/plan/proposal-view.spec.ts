import { describe, expect, it } from 'vitest'

import { week, workout } from './fixtures'
import type { ProposalRow } from './proposals'
import { proposalView } from './proposal-view'
import type { PlanRow } from './rows'
import type { TradeOffFacts } from './trade-offs'

const CURRENT = '0193a1b2-0000-7000-8000-000000000001'
const EASY = '0193a1b2-0000-7000-8000-0000000000e1'
const LONG = '0193a1b2-0000-7000-8000-0000000000e2'
const TEMPO = '0193a1b2-0000-7000-8000-0000000000e3'

const current: PlanRow = {
  id: CURRENT,
  basedOnId: null,
  draftedAt: new Date('2026-11-30T08:00:00Z'),
  approved: true,
  approvedAt: new Date('2026-11-30T09:00:00Z'),
  startsOn: '2026-12-07',
  phases: [
    {
      kind: 'base',
      startsOn: '2026-12-07',
      endsOn: '2026-12-13',
      weeks: [
        week('2026-12-07', [
          workout('2026-12-10', 'running', 40, { id: EASY }),
          workout('2026-12-11', 'running', 45, { id: TEMPO }),
          workout('2026-12-12', 'cycling', 150, { id: LONG, kind: 'long' }),
        ]),
      ],
    },
  ],
  exerciseLists: [],
  steps: [],
  targets: [],
  reasons: [],
  tradeOffs: [],
}

const facts: TradeOffFacts = {
  goalEvents: [],
  timeOff: [],
  today: '2026-12-09',
}

const proposal = (more: Partial<ProposalRow> = {}): ProposalRow => ({
  id: '0193a1b2-0000-7000-8000-000000000003',
  seasonPlanId: CURRENT,
  draftedAt: new Date(2026, 11, 9, 8),
  reasons: [],
  changes: [
    // Out of day order, as a drafter may list them.
    {
      before: LONG,
      after: workout('2026-12-12', 'cycling', 120, {
        kind: 'long',
        reasons: [0],
      }),
    },
    { before: EASY, after: workout('2026-12-10', 'cycling', 50) },
    { before: TEMPO, after: null },
    { before: null, after: workout('2026-12-13', 'cycling', 40) },
  ],
  exerciseLists: [],
  steps: [],
  targets: [],
  workoutReasons: [{ code: 'week-load', params: { share: 0.96 } }],
  answer: null,
  ...more,
})

describe('a Proposal in words', () => {
  it('reads each Workout before and after, by day, with what it does to the Week it lands in', () => {
    const view = proposalView(proposal(), current, facts)

    expect(
      view.changes.map(({ day, before, after }) => [
        day,
        before?.detail,
        after?.detail,
      ])
    ).toEqual([
      ['Thu 10 Dec', 'Run · 40 min · Z2', 'Ride · 50 min · Z2'],
      ['Fri 11 Dec', 'Run · 45 min · Z2', undefined],
      ['Sat 12 Dec', 'Ride · 2 h 30 · Z2', 'Ride · 2 h 00 · Z2'],
      ['Sun 13 Dec', undefined, 'Ride · 40 min · Z2'],
    ])
    expect(view.weeks).toEqual([
      {
        label: 'Week of 7 December',
        load: { before: 235, after: 210 },
        time: { before: '3 h 55', after: '3 h 30' },
      },
    ])
    expect(view.count).toBe('4 changes')
    expect(view.drafted).toBe('Proposed today')
  })

  it('leads with the changed Workout’s own reason while no words exist for the Proposal’s', () => {
    const view = proposalView(
      proposal({ reasons: [{ code: 'missed-workout', params: {} }] }),
      current,
      facts
    )

    expect(view.why).toEqual([])
    expect(view.gist).toBe(
      'This week aims for 96% of your training level, which sets how long it is.'
    )
  })

  it('cannot be approved once the plan on the phone is not the one it was drafted against', () => {
    expect(proposalView(proposal(), current, facts).approvable).toBe(true)
    expect(
      proposalView(
        proposal(),
        { ...current, id: '0193a1b2-0000-7000-8000-000000000009' },
        facts
      ).approvable
    ).toBe(false)
  })
})
