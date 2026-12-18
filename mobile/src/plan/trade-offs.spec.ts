import { describe, expect, it } from 'vitest'

import { type TradeOffFacts, tradeOffLines } from './trade-offs'

const FONDO = '0193a5d0-0000-7000-8000-000000000002'
const MARATHON = '0193a5d0-0000-7000-8000-000000000003'
const INJURY = '0193a5d0-0000-7000-8000-00000000000a'

const facts: TradeOffFacts = {
  goalEvents: [
    { id: FONDO, name: 'Gran Fondo', date: '2027-06-14' },
    { id: MARATHON, name: 'Autumn marathon', date: '2027-10-10' },
  ],
  timeOff: [{ id: INJURY, type: 'injury', startsOn: '2027-03-02' }],
  today: '2027-03-01',
}

describe('what a Draft gave up, in words', () => {
  it('names the Sport brought back and the Goal Event it is for', () => {
    expect(
      tradeOffLines(
        [
          {
            code: 'goal-event-sport-added',
            params: { goalEvent: FONDO, sport: 'cycling' },
          },
        ],
        facts
      )
    ).toEqual(['Your plan trains cycling too, for Gran Fondo on 14 June.'])
  })

  it('says when Base ends, so a Draft approved in the middle of Base agrees with its Week count', () => {
    // Base began on 23 November under the plan before; the Draft plans 12 Weeks of it from today's.
    expect(
      tradeOffLines([{ code: 'no-goal-event', params: { weeks: 12 } }], {
        ...facts,
        today: '2026-12-18',
        phases: [{ kind: 'base', endsOn: '2027-03-07' }],
      })
    ).toEqual([
      'With no goal event, your plan builds your base until 7 March 2027.',
    ])
  })

  it('says a next plan adds bodyweight strength, for a plan drafted before it came', () => {
    expect(
      tradeOffLines([{ code: 'strength-needs-gym', params: {} }], facts)
    ).toEqual([
      'No strength sessions in this plan. Draft your next plan to add bodyweight strength, which needs no gym.',
    ])
  })

  it('names the Goal Event and the time off it falls in', () => {
    expect(
      tradeOffLines(
        [
          {
            code: 'goal-event-during-interruption',
            params: { goalEvent: MARATHON, interruption: INJURY },
          },
        ],
        facts
      )
    ).toEqual([
      'Autumn marathon on 10 October falls in your injury from 2 March, so your plan leaves it out. Move one of them to plan it.',
    ])
  })

  it('still reads when the Goal Event was removed since, and skips a trade-off it has no words for', () => {
    expect(
      tradeOffLines(
        [
          { code: 'a-newer-engine-reason', params: {} },
          {
            code: 'goal-event-in-the-past',
            params: { goalEvent: '0193a5d0-0000-7000-8000-0000000000ff' },
          },
        ],
        facts
      )
    ).toEqual(['A goal event has passed, so your plan leaves it out.'])
  })

  it('counts the weeks a recovery is cut to', () => {
    expect(
      tradeOffLines(
        [
          {
            code: 'recovery-cut-short',
            params: { goalEvent: FONDO, weeks: 1, wanted: 2 },
          },
        ],
        facts
      )
    ).toEqual([
      'Recovery after Gran Fondo is 1 week rather than 2 weeks, to fit what comes next.',
    ])
  })

  it('names both goal events in each trade two close ones make, and skips a reason it does not know', () => {
    const lines = tradeOffLines(
      [
        {
          code: 'goal-events-weighed',
          params: {
            first: FONDO,
            second: MARATHON,
            daysApart: 14,
            by: 'priority',
          },
        },
        {
          code: 'recovery-cut-short',
          params: { goalEvent: FONDO, weeks: 1, wanted: 2, for: MARATHON },
        },
        {
          code: 'taper-cut-short',
          params: { goalEvent: MARATHON, weeks: 0, wanted: 3, for: FONDO },
        },
        {
          code: 'b-event-in-taper',
          params: { goalEvent: FONDO, before: MARATHON },
        },
        {
          code: 'goal-events-weighed',
          params: {
            first: FONDO,
            second: MARATHON,
            daysApart: 14,
            by: 'a-newer-reason',
          },
        },
      ],
      facts
    )

    expect(lines).toHaveLength(4)
    for (const line of lines) {
      expect(line).toContain('Gran Fondo')
      expect(line).toContain('Autumn marathon')
    }
  })
})
