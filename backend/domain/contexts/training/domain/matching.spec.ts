import { describe, expect, it } from 'vitest'

import { type ActivityToMatch, lastDayEnded, pair } from './matching'
import type { PlannedWorkout } from './workout'

const DAY = '2027-01-05'

const workout = (id: string, minutes: number): PlannedWorkout => ({
  id,
  date: DAY,
  movedFrom: null,
  swappedWith: null,
  sport: 'running',
  seconds: minutes * 60,
  trainingLoad: minutes,
  effort: 3,
  steps: [],
})

const activity = (id: string, minutes: number): ActivityToMatch => ({
  id,
  sport: 'running',
  day: DAY,
  seconds: minutes * 60,
  distanceMeters: null,
  averageHeartRate: null,
  averagePower: null,
  trainingLoad: minutes,
  intervals: null,
})

describe('pairing Activities with Workouts', () => {
  it('gives each of two runs on a double day the Workout nearest it in time', () => {
    const paired = pair(
      [activity('a-1', 50), activity('a-2', 70)],
      [workout('w-1', 75), workout('w-2', 45)]
    )

    expect(paired.get('a-1')?.id).toBe('w-2')
    expect(paired.get('a-2')?.id).toBe('w-1')
  })

  it('pairs nothing less than half or more than twice as long as planned', () => {
    const paired = pair(
      [activity('a-commute', 14), activity('a-epic', 125)],
      [workout('w-easy', 30), workout('w-other', 60)]
    )

    expect(paired.size).toBe(0)
  })
})

describe('the last day that has ended', () => {
  it('is, without a time zone, the one whose midnight has passed twelve hours behind UTC', () => {
    expect(lastDayEnded(new Date('2027-01-06T11:59:00Z'), null)).toBe(
      '2027-01-04'
    )
    expect(lastDayEnded(new Date('2027-01-06T12:00:00Z'), null)).toBe(
      '2027-01-05'
    )
  })

  it("is the Athlete's yesterday where they are", () => {
    // Midnight in Amsterdam in winter is 23:00 UTC the day before.
    expect(
      lastDayEnded(new Date('2027-01-04T22:59:00Z'), 'Europe/Amsterdam')
    ).toBe('2027-01-03')
    expect(
      lastDayEnded(new Date('2027-01-04T23:00:00Z'), 'Europe/Amsterdam')
    ).toBe('2027-01-04')
  })
})
