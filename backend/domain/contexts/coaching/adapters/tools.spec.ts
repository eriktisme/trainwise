import { describe, expect, it } from 'vitest'

import { workoutIdOf } from '@/domain/contexts/planning'

import { breaksShown, coachTools, proposalsShown } from './tools'

const [activities] = coachTools(
  () => Promise.reject(new Error('Only the input is read.')),
  () => {},
  new Date(),
  '019b1d2e-0000-7000-8000-000000000000'
).filter(({ name }) => name === 'activities')

const takes = (input: object) => {
  try {
    activities?.parse(input)
    return true
  } catch {
    return false
  }
}

describe('the activities tool', () => {
  it.each([
    ['a day it cannot read', { from: '1 December', until: '2026-12-14' }],
    ['an end before its start', { from: '2026-12-14', until: '2026-12-01' }],
    ['days 43 apart', { from: '2026-11-01', until: '2026-12-14' }],
  ])('refuses %s', (_, input) => {
    expect(takes(input)).toBe(false)
  })

  it('takes days 42 apart, as its description says', () => {
    expect(takes({ from: '2026-11-02', until: '2026-12-14' })).toBe(true)
  })
})

describe('the waiting_proposals tool', () => {
  it('gives each Workout a Proposal changes its day in the plan now, so the Coach can say where it moves from', () => {
    const planned = [
      { key: '2026-12-15/0', workout: { date: '2026-12-15' } },
    ] as unknown as Parameters<typeof proposalsShown>[2]
    const waiting = [
      {
        proposal: { id: 'proposal', reasons: [] },
        changes: [{ before: '2026-12-15/0', after: null }],
      },
    ] as unknown as Parameters<typeof proposalsShown>[1]

    expect(
      proposalsShown('athlete', waiting, planned, '2026-12-14')[0]?.changes
    ).toEqual([
      {
        before: {
          id: workoutIdOf('athlete', '2026-12-15/0'),
          date: { date: '2026-12-15', display: 'Tuesday 15 December' },
        },
        after: null,
      },
    ])
  })
})

describe('the rules a what-if or a Workout Option breaks', () => {
  it('names each on its day as the app shows it, so the Coach quotes the day rather than writing its own', () => {
    expect(
      breaksShown(
        [{ code: 'too-many-on-day', date: '2027-02-17' }],
        '2026-12-14'
      )
    ).toEqual([
      {
        code: 'too-many-on-day',
        date: { date: '2027-02-17', display: 'Wednesday 17 February 2027' },
      },
    ])
  })
})
