import type { PlannedTradeOff } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { week, workout } from './fixtures'
import type { ProposalRow } from './proposals'
import { proposalReasonLines, proposalView } from './proposal-view'
import { missedLines } from './workout-reasons'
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
  changes: [],
  format: null,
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

const missed = (params: PlannedTradeOff['params']): PlannedTradeOff => ({
  code: 'missed-workout',
  params: { date: '2026-12-08', sport: 'running', kind: 'long', ...params },
})

const lift = (exercise: string) => ({
  exercise,
  sets: 3,
  reps: 8,
  seconds: null,
  eachSide: false,
  restSeconds: 90,
  kilograms: null,
  repsInReserve: 2,
})

const strength = (date: string, id?: string) =>
  workout(date, 'strength', 45, {
    kind: 'strength',
    exerciseList: 0,
    ...(id === undefined ? {} : { id }),
  })

// A swap's wording, with `by` set or not.
const swapGist = (params: Record<string, string>) =>
  proposalView(
    proposal({
      reasons: [
        {
          code: 'swapped',
          params: { from: '2026-12-10', to: '2026-12-12', ...params },
        },
      ],
    }),
    current,
    facts
  ).gist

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

  it('shows the exercises before and after only where a strength Workout’s exercises change', () => {
    const STRENGTH = '0193a1b2-0000-7000-8000-0000000000e5'
    const MOVED = '0193a1b2-0000-7000-8000-0000000000e6'
    const withStrength: PlanRow = {
      ...current,
      phases: [
        {
          kind: 'base',
          startsOn: '2026-12-07',
          endsOn: '2026-12-13',
          weeks: [
            week('2026-12-07', [
              strength('2026-12-10', STRENGTH),
              strength('2026-12-11', MOVED),
            ]),
          ],
        },
      ],
      exerciseLists: [[lift('split-squat'), lift('plank')]],
    }

    const view = proposalView(
      proposal({
        changes: [
          {
            before: STRENGTH,
            after: { ...strength('2026-12-10'), exerciseList: 1 },
          },
          { before: MOVED, after: strength('2026-12-12') },
        ],
        exerciseLists: [
          [lift('split-squat'), lift('plank')],
          [lift('dumbbell-row'), lift('plank')],
        ],
      }),
      withStrength,
      facts
    )

    expect(
      view.changes.map(({ before, after }) => [
        before?.exerciseNames,
        after?.exerciseNames,
      ])
    ).toEqual([
      ['Split squat, Plank', 'Dumbbell row, Plank'],
      [undefined, undefined],
    ])
  })

  it('leads with the changed Workout’s own reason while no words exist for the Proposal’s', () => {
    const view = proposalView(
      proposal({ reasons: [{ code: 'a-newer-drafter-reason', params: {} }] }),
      current,
      facts
    )

    expect(view.why).toEqual([])
    expect(view.gist).toBe(
      'This week is lighter, at 96% of your usual training, which sets how long it is.'
    )
  })

  it('words every reason a Proposal is drafted with, and leads with it', () => {
    // One of each the backend sends: a Workout Option, a Missed Workout's Resolution, and pain.
    const sent: PlannedTradeOff[] = [
      { code: 'moved', params: { from: '2026-12-10' } },
      { code: 'swapped', params: { from: '2026-12-10', to: '2026-12-12' } },
      { code: 'shortened', params: { from: 90 } },
      { code: 'eased', params: { from: 'threshold-run' } },
      missed({ resolution: 'reschedule', to: '2026-12-10' }),
      missed({ resolution: 'replace', to: '2026-12-10' }),
      missed({ resolution: 'skip', why: 'not-made-up', kind: 'easy' }),
      missed({ resolution: 'skip', why: 'no-room' }),
      {
        code: 'pain-eased',
        params: {
          area: 'knee',
          severity: 'moderate',
          movement: 'unchanged',
          restriction: 'no-running',
          from: '2026-12-09',
          until: '2026-12-13',
        },
      },
      { code: 'pain-lengthened', params: { pain: 'earlier' } },
      {
        code: 'race-recovery',
        params: {
          goalEvent: 'g-1',
          sport: 'running',
          minutes: 103,
          shortUntil: '2026-12-11',
          until: '2026-12-14',
          noRunningUntil: '2026-12-11',
        },
      },
      { code: 'see-a-professional', params: {} },
      { code: 'readiness', params: { judgement: 'easy-only' } },
      { code: 'off', params: { part: 'sleep', position: 'below' } },
      { code: 'far-off', params: { part: 'form', position: 'below' } },
      { code: 'held-off', params: { part: 'hrv', days: 3 } },
      { code: 'felt-worse', params: { part: 'sleep' } },
      { code: 'rest-if-unwell', params: {} },
      {
        code: 'easier-day',
        params: {
          change: 'eased',
          sport: 'running',
          kind: 'hard',
          minutes: 45,
        },
      },
      {
        code: 'easier-day',
        params: {
          change: 'trimmed',
          sport: 'running',
          kind: 'long',
          date: '2026-12-13',
          from: 90,
          minutes: 75,
        },
      },
    ]

    const views = sent.map((reason) =>
      proposalView(proposal({ reasons: [reason] }), current, facts)
    )

    for (const view of views) {
      expect(view.why).toHaveLength(1)
      expect(view.why[0]).toMatch(/\S/)
      expect(view.gist).toBe(view.why[0])
    }
    // Each Resolution says something of its own.
    expect(new Set(views.slice(4, 8).map(({ gist }) => gist)).size).toBe(4)
  })

  it('says the Coach suggests a Workout Option it drafted, never that the Athlete chose it', () => {
    expect(swapGist({ by: 'coach' })).toMatch(/^The Coach suggests swapping /)
    expect(swapGist({})).toMatch(/^You chose to swap /)
  })

  it('leads an easier day with Readiness, says plainly where the long session goes, skips a change it has no words for, and names no illness', () => {
    const view = proposalView(
      proposal({
        reasons: [
          { code: 'readiness', params: { judgement: 'go-easier' } },
          {
            code: 'far-off',
            params: { part: 'resting-heart-rate', position: 'above' },
          },
          { code: 'rest-if-unwell', params: {} },
          {
            code: 'easier-day',
            params: {
              change: 'swapped',
              sport: 'cycling',
              kind: 'long',
              to: '2026-12-13',
              withSport: 'running',
              withKind: 'easy',
            },
          },
          { code: 'easier-day', params: { change: 'from-a-later-build' } },
        ],
      }),
      current,
      facts
    )

    const swap = view.why.at(-1) ?? ''
    expect(view.why).toHaveLength(4)
    expect(view.gist).toContain('go easier')
    for (const said of ['long ride', 'Sunday', 'easy run'])
      expect(swap).toContain(said)
    expect(view.why.join(' ')).not.toMatch(/illness|sick|virus|infection/i)
  })

  it('says a skipped Missed Workout as the Week does, and two that read the same once', () => {
    const skip = missed({
      resolution: 'skip',
      why: 'no-room',
      date: '2026-12-08',
    })

    const view = proposalView(
      proposal({ reasons: [skip, skip] }),
      current,
      facts
    )

    expect(view.why).toHaveLength(1)
    expect(view.why[0]).toContain(
      missedLines(
        [{ code: 'skipped', params: { why: 'no-room' } }],
        'running'
      )[0]
    )
  })

  it('leads with the pain, and still shows the card to see a professional', () => {
    const view = proposalView(
      proposal({
        reasons: [
          {
            code: 'pain-eased',
            params: {
              area: 'knee',
              severity: 'severe',
              restriction: 'no-training',
              until: '2026-12-15',
            },
          },
          { code: 'see-a-professional', params: {} },
        ],
      }),
      current,
      facts
    )

    expect(view.gist).toBe(view.why[0])
    expect(view.care).toBe(view.why[1])
    expect(proposalView(proposal(), current, facts).care).toBeUndefined()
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

  it("counts a mobility session it takes out in the Week's time, never in its load", () => {
    const MOBILITY = '0193a1b2-0000-7000-8000-0000000000e5'
    const mobility = workout('2026-12-09', 'mobility', 20, {
      id: MOBILITY,
      kind: 'mobility',
    })
    const plan: PlanRow = {
      ...current,
      phases: current.phases.map((phase) => ({
        ...phase,
        weeks: phase.weeks.map((each, at) =>
          at === 0
            ? {
                ...each,
                minutes: each.minutes + 20,
                workouts: [mobility, ...each.workouts],
              }
            : each
        ),
      })),
    }

    const view = proposalView(
      proposal({ changes: [{ before: MOBILITY, after: null }] }),
      plan,
      facts
    )

    expect(view.weeks.map(({ load, time }) => [load, time])).toEqual([
      [
        { before: 235, after: 235 },
        { before: '4 h 15', after: '3 h 55' },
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

  it('shows each day of a swap as it was and as it will be, and a day a Workout moves onto as empty before', () => {
    const view = proposalView(
      proposal({
        changes: [
          { before: EASY, after: workout('2026-12-12', 'running', 40) },
          {
            before: LONG,
            after: workout('2026-12-10', 'cycling', 150, { kind: 'long' }),
          },
          { before: TEMPO, after: workout('2026-12-13', 'running', 45) },
        ],
      }),
      current,
      facts
    )

    expect(
      view.changes.map(({ date, before, after }) => [
        date,
        before?.detail,
        after?.detail,
      ])
    ).toEqual([
      ['2026-12-10', 'Run · 40 min · Z2', 'Ride · 2 h 30 · Z2'],
      ['2026-12-12', 'Ride · 2 h 30 · Z2', 'Run · 40 min · Z2'],
      ['2026-12-13', undefined, 'Run · 45 min · Z2'],
    ])
  })

  it('cannot be approved once the plan on the phone is not the one it was drafted against', () => {
    expect(proposalView(proposal(), current, facts).cannotAccept).toBe(
      undefined
    )
    expect(
      proposalView(
        proposal(),
        { ...current, id: '0193a1b2-0000-7000-8000-000000000009' },
        facts
      ).cannotAccept
    ).toBeDefined()
  })
})

describe('a Proposal made from a what-if', () => {
  it('says which what-if the Athlete asked', () => {
    const [line] = proposalReasonLines(
      [
        {
          code: 'scenario',
          params: { change: 'miss-week', weekOf: '2027-01-18' },
        },
      ],
      facts
    )
    expect(line).toMatch(/miss the week of 18 January/)
  })
})
