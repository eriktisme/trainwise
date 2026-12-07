import { describe, expect, it } from 'vitest'

import {
  activityFromIntervals,
  FIRST_PAGE,
  type IntervalsActivity,
  PAGE_SIZE,
  turnPage,
} from './import'

const listed = (id: string, local: string): IntervalsActivity => ({
  id,
  start_date_local: local,
})

describe('an Activity from Intervals.icu', () => {
  it('keeps what the device measured, and leaves out what it did not', () => {
    const activity = activityFromIntervals({
      id: 'i42',
      start_date: '2026-11-02T06:30:00Z',
      type: 'WeightTraining',
      name: 'Gym',
      moving_time: 2700,
      distance: 0,
      icu_training_load: 31.6,
    })

    expect(activity).toEqual({
      providerActivityId: 'i42',
      sport: 'strength',
      name: 'Gym',
      startedAt: new Date('2026-11-02T06:30:00Z'),
      durationSeconds: 2700,
      distanceMeters: null,
      averageHeartRate: null,
      averagePower: null,
      trainingLoad: 32,
    })
  })

  it('is skipped when TrainWise has no Sport for it, or Intervals.icu lists it without its data', () => {
    expect(
      activityFromIntervals({
        id: 'i1',
        start_date: '2026-11-02T06:30:00Z',
        type: 'Swim',
        moving_time: 1800,
      })
    ).toBeUndefined()
    // As Intervals.icu lists an Activity it got from Strava.
    expect(activityFromIntervals({ id: 'i2', type: 'Run' })).toBeUndefined()
  })
})

describe('the next page', () => {
  it('ends at the earliest start of this one, skipping what was already seen there', () => {
    const full = Array.from({ length: PAGE_SIZE }, (_, index) =>
      listed(
        `i${index}`,
        `2026-11-${String(30 - Math.floor(index / 20)).padStart(2, '0')}T07:00:00`
      )
    )

    const first = turnPage(FIRST_PAGE, full)
    const atEarliest = full.filter(
      (activity) => activity.start_date_local === '2026-11-06T07:00:00'
    )
    const second = turnPage(first.next ?? FIRST_PAGE, [
      ...atEarliest,
      listed('older', '2026-11-05T07:00:00'),
    ])

    expect(first.next?.newest).toBe('2026-11-06T07:00:00')
    expect(second.fresh.map((activity) => activity.id)).toEqual(['older'])
    expect(second.next).toBeNull()
  })
})
