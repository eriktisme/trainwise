import { describe, expect, it } from 'vitest'

import {
  activityFromIntervals,
  FIRST_PAGE,
  type IntervalsActivity,
  PAGE_SIZE,
  turnPage,
  UnreadablePage,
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
      elevationGainMeters: null,
      deviceName: null,
      race: null,
      startedOn: null,
      intervals: null,
      timeInZones: { by: null, zones: [] },
    })
  })

  it("keeps the Athlete's own day it started on, and the parts Intervals.icu told apart", () => {
    const activity = activityFromIntervals({
      id: 'i44',
      // An evening run in New York is the next day in UTC.
      start_date: '2026-11-03T00:30:00Z',
      start_date_local: '2026-11-02T19:30:00',
      type: 'Run',
      moving_time: 1800,
      total_elevation_gain: 84.6,
      device_name: ' Garmin Forerunner 965 ',
      icu_intervals: [
        { type: 'RECOVERY', moving_time: 600, distance: 1500 },
        {
          type: 'WORK',
          moving_time: 360,
          distance: 1250.4,
          average_heartrate: 171.6,
          training_load: 9.4,
        },
      ],
    })

    expect(activity).toMatchObject({
      startedOn: '2026-11-02',
      elevationGainMeters: 85,
      deviceName: 'Garmin Forerunner 965',
      intervals: [
        {
          kind: 'recovery',
          seconds: 600,
          distanceMeters: 1500,
          averageHeartRate: null,
          averagePower: null,
          trainingLoad: null,
        },
        {
          kind: 'work',
          seconds: 360,
          distanceMeters: 1250,
          averageHeartRate: 172,
          averagePower: null,
          trainingLoad: 9,
        },
      ],
    })
  })

  it('leaves out a reading that rounds to nothing', () => {
    const activity = activityFromIntervals({
      id: 'i43',
      start_date: '2026-11-02T06:30:00Z',
      type: 'Ride',
      moving_time: 3600,
      average_heartrate: 0.4,
      icu_average_watts: 0.3,
      total_elevation_gain: 0.2,
      device_name: ' ',
    })

    expect(activity).toMatchObject({
      averageHeartRate: null,
      averagePower: null,
      elevationGainMeters: null,
      deviceName: null,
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
    // As Intervals.icu lists an Activity it got from Strava, even with a time and a type.
    expect(
      activityFromIntervals({
        id: 'i2',
        start_date: '2026-11-02T06:30:00Z',
        start_date_local: '2026-11-02T07:30:00',
        type: 'Run',
        moving_time: 1800,
        source: 'STRAVA',
      })
    ).toBeUndefined()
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

describe('a page that cannot be paged on from', () => {
  const fullPage = (localOf: (index: number) => string | undefined) =>
    Array.from({ length: PAGE_SIZE }, (_, index): IntervalsActivity => ({
      id: `i${index}`,
      start_date_local: localOf(index),
      source: 'STRAVA',
    }))

  it('is refused rather than taken as the end, when a full page has no start time', () => {
    expect(() =>
      turnPage(
        FIRST_PAGE,
        fullPage(() => undefined)
      )
    ).toThrow(UnreadablePage)
  })

  it('pages on from a full page of Strava stubs, which carry no data but still have a time', () => {
    const turned = turnPage(
      FIRST_PAGE,
      fullPage(
        (index) =>
          `2026-10-${String(30 - Math.floor(index / 20)).padStart(2, '0')}T07:00:00`
      )
    )

    expect(turned.next?.newest).toBe('2026-10-06T07:00:00')
  })

  it('is refused when it is not newest first by local start time', () => {
    expect(() =>
      turnPage(FIRST_PAGE, [
        listed('a', '2026-11-02T07:00:00'),
        listed('b', '2026-11-03T07:00:00'),
      ])
    ).toThrow(UnreadablePage)
  })
})
