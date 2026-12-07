import { describe, expect, it } from 'vitest'

import { thresholdsFromIntervals } from './intervals-thresholds'

// Trimmed from a GET /api/v1/athlete/{id} answer, in WithSportSettings' shape, with five custom power zones.
const FIVE_ZONES = {
  id: 'i100001',
  icu_resting_hr: 47,
  sportSettings: [
    {
      id: 11,
      types: ['Ride', 'VirtualRide'],
      ftp: 248,
      lthr: 163,
      max_hr: 182,
      threshold_pace: 0,
      power_zones: [55, 75, 90, 105, 999],
      power_zone_names: ['Recovery', 'Endurance', 'Tempo', 'Threshold'],
      hr_zones: null,
      pace_zones: null,
      updated: '2026-09-03T18:12:00.000+00:00',
      w_prime: 20000,
    },
  ],
}

describe('Thresholds from Intervals.icu', () => {
  it('keeps however many Zones the Athlete set there, with their names and an open top Zone', () => {
    const { sports, restingHeartRate } = thresholdsFromIntervals(FIVE_ZONES)

    expect(restingHeartRate).toBe(47)
    expect(sports).toEqual([
      {
        sport: 'cycling',
        thresholdPace: null,
        thresholdPower: 248,
        thresholdHeartRate: 163,
        maxHeartRate: 182,
        paceZones: [],
        powerZones: [
          { name: 'Recovery', upTo: 55 },
          { name: 'Endurance', upTo: 75 },
          { name: 'Tempo', upTo: 90 },
          { name: 'Threshold', upTo: 105 },
          { name: null, upTo: null },
        ],
        heartRateZones: [],
        setAt: new Date('2026-09-03T18:12:00Z'),
      },
    ])
  })

  it('leaves out a Zone whose ceiling is zero or not above the one before, and any value that is not a number', () => {
    const { sports } = thresholdsFromIntervals({
      icu_resting_hr: Number.NaN,
      sportSettings: [
        {
          types: ['Ride'],
          ftp: 247.6,
          lthr: Number.POSITIVE_INFINITY,
          power_zones: [55, 0, 75, 70, 999],
          power_zone_names: ['Recovery', 'Broken', 'Endurance', 'Lower'],
        },
      ],
    })

    expect(sports[0]?.thresholdPower).toBe(248)
    expect(sports[0]?.thresholdHeartRate).toBeNull()
    expect(sports[0]?.powerZones).toEqual([
      { name: 'Recovery', upTo: 55 },
      { name: 'Endurance', upTo: 75 },
      { name: null, upTo: null },
    ])
  })
})
