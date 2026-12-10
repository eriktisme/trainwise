import { describe, expect, it } from 'vitest'

import { wellnessFromIntervals } from './wellness'

describe("a day of Intervals.icu's wellness", () => {
  it('keeps each kind of HRV as its own measure, and every value as sent', () => {
    expect(
      wellnessFromIntervals({
        id: '2027-01-12',
        sleepSecs: 26_100,
        sleepQuality: 2,
        restingHR: 47,
        hrv: 61.5,
        hrvSDNN: 74.2,
      })
    ).toEqual({
      day: '2027-01-12',
      measures: {
        'sleep duration': 26_100,
        'sleep quality': 2,
        'resting heart rate': 47,
        'hrv rmssd': 61.5,
        'hrv sdnn': 74.2,
      },
    })
  })
})
