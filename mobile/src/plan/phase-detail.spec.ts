import { describe, expect, it } from 'vitest'

import { phase, week, workout } from './fixtures'
import { phaseDetail } from './phase-detail'

const RUN_DONE = '0193a1b2-0000-7000-8000-000000000011'

// Base from Monday 30 November: two weeks over, today in the third, one easier week ahead and one with long sessions.
const base = {
  ...phase('base', '2026-11-30', 5),
  weeks: [
    week('2026-11-30', [workout('2026-12-01', 'running', 60)]),
    week('2026-12-07', [workout('2026-12-08', 'running', 60)]),
    week('2026-12-14', [
      workout('2026-12-15', 'running', 45, { id: RUN_DONE }),
      workout('2026-12-19', 'cycling', 120),
    ]),
    {
      ...week('2026-12-21', [workout('2026-12-22', 'running', 40)]),
      kind: 'recovery',
    },
    week('2026-12-28', [
      workout('2026-12-29', 'running', 80, { kind: 'long' }),
      workout('2027-01-02', 'cycling', 180, { kind: 'long' }),
    ]),
  ],
}
const seasonPhases = [base, phase('build', '2027-01-04', 2)]
const SEASON = { startsOn: '2026-11-30', endsOn: '2027-01-17' }

const detail = phaseDetail(seasonPhases, 0, {
  today: '2026-12-16',
  done: new Set([RUN_DONE]),
  trained: [
    { startedAt: new Date(2026, 11, 1, 7), durationSeconds: 3400, match: null },
    {
      startedAt: new Date(2026, 11, 15, 7),
      durationSeconds: 2700,
      match: null,
    },
  ],
  season: SEASON,
})

describe('a phase, week by week', () => {
  it('says what was trained in a week that is over, what is done this week, and what a week ahead holds', () => {
    expect(detail?.weeks.map(({ when, note }) => [when, note])).toEqual([
      ['past', 'Trained 57 min'],
      ['past', 'Nothing trained'],
      ['now', 'This week · 1 of 2 workouts done'],
      ['ahead', 'Easier week'],
      ['ahead', 'Long run 1 h 20 · Long ride 3 h 00'],
    ])
  })

  it('says which week of it today is in, and leads on to the next phase', () => {
    expect(detail?.here).toEqual({ week: 3, of: 5 })
    expect(detail?.next?.index).toBe(1)
    expect(detail?.next?.line).toMatch(/^Next: Build, from 4 January/)
  })

  it('has nothing to show for a phase the plan does not have', () => {
    expect(
      phaseDetail(seasonPhases, 2, {
        today: '2026-12-16',
        done: new Set(),
        trained: [],
        season: SEASON,
      })
    ).toBeUndefined()
  })
})
