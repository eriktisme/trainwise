import { describe, expect, it } from 'vitest'

import { AddGoalEvent } from './goal-events'

const marathon = {
  id: '01936f6e-4c3a-7d2b-9a41-5e2f8c1b0a77',
  name: 'Autumn marathon',
  date: '2027-10-10',
  sport: 'running',
  distanceMeters: 42_195,
  priority: 'A',
  minimumTarget: { kind: 'time', seconds: 15_300 },
  stretchTarget: { kind: 'time', seconds: 14_400 },
}

const FOURTEEN_DAYS = 14 * 24 * 60 * 60

describe('AddGoalEvent', () => {
  it('takes a Goal Event at every bound', () => {
    const atBounds = {
      ...marathon,
      date: '2999-12-31',
      distanceMeters: 2_000_000,
      climbingMeters: 100_000,
      courseType: 'mountainous',
      minimumTarget: { kind: 'finish' },
      stretchTarget: { kind: 'time', seconds: FOURTEEN_DAYS },
    }

    expect(AddGoalEvent.safeParse(atBounds).success).toBe(true)
    expect(
      AddGoalEvent.safeParse({ ...marathon, date: '2000-01-01' }).success
    ).toBe(true)
  })

  it.each([
    ['a distance over 2,000 km', { distanceMeters: 2_000_001 }],
    ['climbing over 100 km', { climbingMeters: 100_001 }],
    ['climbing below nothing', { climbingMeters: -1 }],
    ['a course type it does not know', { courseType: 'alpine' }],
    [
      'a minimum Target over 14 days',
      { minimumTarget: { kind: 'time', seconds: FOURTEEN_DAYS + 1 } },
    ],
    [
      'a stretch Target over 14 days, over a minimum of finishing',
      {
        minimumTarget: { kind: 'finish' },
        stretchTarget: { kind: 'time', seconds: FOURTEEN_DAYS + 1 },
      },
    ],
    ['a name with a control character', { name: 'Autumn\u0000marathon' }],
    ['a name with a line break', { name: 'Autumn\nmarathon' }],
    ['a name over 120 characters', { name: 'a'.repeat(121) }],
    ['a date before 2000', { date: '1999-12-31' }],
    ['a date after 2999', { date: '3000-01-01' }],
  ])('refuses %s', (_, change) => {
    expect(AddGoalEvent.safeParse({ ...marathon, ...change }).success).toBe(
      false
    )
  })
})
