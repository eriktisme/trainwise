import type { GoalEventOutlook, Scenario, WeekTotals } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { type AnswerFacts, answerView, breakLines, refusalOf } from './answer'

const HALF = '0193a5d0-0000-7000-8000-000000000001'
const FONDO = '0193a5d0-0000-7000-8000-000000000002'
const HOLIDAY = '0193a5d0-0000-7000-8000-00000000000a'

const facts: AnswerFacts = {
  goalEvents: [
    {
      id: HALF,
      name: 'Rotterdam Half',
      date: '2027-04-11',
      sport: 'running',
      priority: 'A',
    },
    {
      id: FONDO,
      name: 'Gran Fondo',
      date: '2027-06-26',
      sport: 'cycling',
      priority: 'B',
    },
  ],
  timeOff: [
    {
      id: HOLIDAY,
      type: 'holiday',
      startsOn: '2027-05-03',
      endsOn: '2027-05-09',
    },
  ],
  today: '2027-01-04',
}

const outlook = (likely: number): GoalEventOutlook => ({
  condition: { fitness: 64, fatigue: 41, form: 23 },
  confidence: 'medium',
  onTheDay: {
    fastestSeconds: likely - 360,
    likelySeconds: likely,
    slowestSeconds: likely + 360,
  },
  targets: [
    {
      which: 'minimum',
      target: { kind: 'time', seconds: 6900 },
      outlook: 'likely',
    },
  ],
  gaps: [],
})

const totals = (load: number): WeekTotals => ({
  trainingLoad: load,
  minutes: load,
  running: load,
  cycling: 0,
  strength: 0,
})

const explored = (
  proposal: (Scenario & { status: 'explored' })['proposal']
): Scenario & { status: 'explored' } => ({
  status: 'explored',
  weeks: [
    {
      startsOn: '2027-01-11',
      changed: false,
      before: totals(350),
      after: totals(350),
      reasons: [],
    },
    {
      startsOn: '2027-01-18',
      changed: true,
      before: totals(351),
      after: totals(0),
      reasons: [],
    },
    {
      startsOn: '2027-01-25',
      changed: true,
      before: totals(226),
      after: totals(302),
      reasons: [],
    },
  ],
  // The Gran Fondo first, as the server may send them.
  goalEvents: [
    { goalEventId: FONDO, before: outlook(15420), after: outlook(15420) },
    { goalEventId: HALF, before: outlook(6720), after: outlook(6900) },
  ],
  tradeOffs: [],
  proposal,
})

describe('an explored what-if', () => {
  const answer = answerView(
    explored({ status: 'possible' }),
    { kind: 'miss-week', weekOf: '2027-01-18' },
    facts
  )

  it('lists the Goal Events by date, one line for each it leaves alone', () => {
    expect(answer.events.map(({ name, same }) => [name, same])).toEqual([
      ['Rotterdam Half', false],
      ['Gran Fondo', true],
    ])
  })

  it('says how far the likely time moves, and which way', () => {
    expect(answer.events[0]?.verdict).toMatch(/3 minutes slower/)
  })

  it('draws the plan and the what-if on one axis, the what-if strong', () => {
    expect(
      answer.events[0]?.range?.rows.map(({ label, strong }) => [label, strong])
    ).toEqual([
      ['Your plan', false],
      ['What if', true],
    ])
  })

  it('shows only the Weeks it changes, out of every Week ahead', () => {
    expect(answer.weeks.map(({ startsOn }) => startsOn)).toEqual([
      '2027-01-18',
      '2027-01-25',
    ])
    expect(answer.weeksAhead).toBe(3)
    expect(answer.notProposal).toBeUndefined()
  })
})

const notProposal = (change: Parameters<typeof answerView>[1]) =>
  answerView(
    explored({ status: 'not possible', reason: 'too-large', breaks: [] }),
    change,
    facts
  ).notProposal

describe('a what-if too large for one Proposal', () => {
  it('leads more hours to Availability, with the hours to add', () => {
    expect(
      notProposal({ kind: 'sport-hours', sport: 'cycling', hours: 2 })?.way
    ).toMatchObject({
      to: 'availability',
      hours: 2,
    })
  })

  it('leads a Priority to its Goal Event', () => {
    expect(
      notProposal({
        kind: 'goal-event-priority',
        goalEventId: HALF,
        priority: 'B',
      })?.way
    ).toMatchObject({ to: 'goal-event', id: HALF })
  })

  it('offers no way on where no setting plans it', () => {
    expect(
      notProposal({ kind: 'less-volume', share: 0.8 })?.way
    ).toBeUndefined()
  })
})

describe('the rules a what-if breaks', () => {
  it('says each rule once, from the first day it breaks it', () => {
    const lines = breakLines(
      [
        { code: 'hours', date: '2027-01-18' },
        { code: 'hours', date: '2027-01-11' },
        { code: 'a-rule-from-a-newer-engine', date: '2027-02-01' },
      ],
      facts.today
    )
    expect(lines).toHaveLength(2)
    expect(lines[0]).toMatch(/11 January/)
  })
})

describe('a what-if the engine would not plan', () => {
  it('names the time off a week to miss already holds', () => {
    const said = refusalOf(
      {
        code: 'week-off-already',
        params: { weekOf: '2027-05-03', interruption: HOLIDAY },
      },
      [],
      { kind: 'miss-week', weekOf: '2027-05-03' },
      facts
    )
    expect(said.message).toMatch(/holiday from 3 May/)
  })
})
