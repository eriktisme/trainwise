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
const NEXT_LONG = '0193a1b2-0000-7000-8000-0000000000e4'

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
      endsOn: '2026-12-20',
      weeks: [
        week('2026-12-07', [
          workout('2026-12-10', 'running', 40, { id: EASY }),
          workout('2026-12-11', 'running', 45, { id: TEMPO }),
          workout('2026-12-12', 'cycling', 150, { id: LONG, kind: 'long' }),
        ]),
        week('2026-12-14', [
          workout('2026-12-19', 'cycling', 120, {
            id: NEXT_LONG,
            kind: 'long',
          }),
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
    expect(
      view.weeks.map(({ label, load, time }) => [label, load, time])
    ).toEqual([
      [
        'Week of 7 December',
        { before: 235, after: 210 },
        { before: '3 h 55', after: '3 h 30' },
      ],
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
      'This week is lighter, at 96% of your usual training, which sets how long it is.'
    )
  })

  it('lists the trim that lets a later Week build back gradually under that Week, saying why', () => {
    const view = proposalView(
      proposal({
        changes: [
          { before: EASY, after: null },
          {
            before: NEXT_LONG,
            after: workout('2026-12-19', 'cycling', 110, {
              kind: 'long',
              reasons: [0],
            }),
          },
        ],
        workoutReasons: [{ code: 'builds-back', params: { ceiling: 250 } }],
      }),
      current,
      facts
    )

    expect(
      view.weeks.map(({ label, changes }) => [
        label,
        changes.map(({ day, before, after, why }) => [
          day,
          before?.detail,
          after?.detail,
          why,
        ]),
      ])
    ).toEqual([
      [
        'Week of 7 December',
        [['Thu 10 Dec', 'Run · 40 min · Z2', undefined, []]],
      ],
      [
        'Week of 14 December',
        [
          [
            'Sat 19 Dec',
            'Ride · 2 h 00 · Z2',
            'Ride · 1 h 50 · Z2',
            [
              'Shortened so your training builds back gradually after the easier days.',
            ],
          ],
        ],
      ],
    ])
  })

  it('lists a Workout moved across Weeks under both, and keeps the drafter’s order within a day', () => {
    const added = Array.from({ length: 11 }, (_, n) => ({
      before: null,
      after: workout('2026-12-13', 'cycling', 30 + n),
    }))
    const moved = 'Run · 40 min · Z2'
    const view = proposalView(
      proposal({
        changes: [
          { before: EASY, after: workout('2026-12-15', 'running', 40) },
          ...added,
        ],
      }),
      current,
      facts
    )

    expect(
      view.weeks.map(({ changes }) => changes.map(({ after }) => after?.detail))
    ).toEqual([
      [...added.map((_, n) => `Ride · ${30 + n} min · Z2`), moved],
      [moved],
    ])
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
