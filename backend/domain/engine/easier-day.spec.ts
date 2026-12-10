import { describe, expect, it } from 'vitest'

import { easierDay } from './easier-day'
import { codesOf, input } from './examples'
import { planSeason } from './plan-season'
import type { Judgement, Readiness } from './readiness'

const plan = planSeason(input())
// The second Week: Tuesday's hard run, easy days after, Sunday's long run.
const TUESDAY = '2027-01-12'
const WEDNESDAY = '2027-01-13'
const SUNDAY = '2027-01-17'

const readiness = (
  day: string,
  judgement: Judgement | null = 'go-easier'
): Readiness => ({
  day,
  judgement,
  reasons: [
    { code: 'far-off', params: { part: 'hrv', position: 'below' } },
    { code: 'off', params: { part: 'sleep', position: 'below' } },
  ],
  parts: [],
})

const easier = (day: string, judgement?: Judgement | null) =>
  easierDay(input(), plan, readiness(day, judgement))

describe('an easier day for Readiness', () => {
  it('makes today’s hard session easy, saying why with Readiness’s own reasons', () => {
    const made = easier(TUESDAY)

    expect(made?.changes.map(({ from, to }) => [from.kind, to.kind])).toEqual([
      ['hard', 'easy'],
    ])
    expect(made?.reasons).toEqual([
      { code: 'readiness', params: { judgement: 'go-easier' } },
      { code: 'far-off', params: { part: 'hrv', position: 'below' } },
      { code: 'off', params: { part: 'sleep', position: 'below' } },
      {
        code: 'easier-day',
        params: {
          change: 'eased',
          sport: 'running',
          kind: 'hard',
          minutes: 50,
        },
      },
    ])
    const eased = made?.changes[0]?.to.reasons.find(
      ({ code }) => code === 'eased'
    )
    expect(eased?.params.for).toBe('readiness')
  })

  it('shortens a long session, which has no easier version', () => {
    const made = easier(SUNDAY, 'easy-only')

    expect(made?.changes.map(({ to }) => [to.kind, to.date])).toEqual([
      ['long', SUNDAY],
    ])
    expect(codesOf(made?.reasons ?? []).at(-1)).toBe('easier-day')
    expect(made?.reasons.at(-1)?.params.change).toBe('shortened')
  })

  it('proposes nothing on a ready day, without a judgement, or with nothing hard or long today', () => {
    expect(easier(TUESDAY, 'ready')).toBeNull()
    expect(easier(TUESDAY, null)).toBeNull()
    expect(easier(WEDNESDAY, 'easy-only')).toBeNull()
  })
})
