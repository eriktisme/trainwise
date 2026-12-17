import { describe, expect, it } from 'vitest'

import { activityFromIntervals, type IntervalsActivity } from './import'

const RUN: IntervalsActivity = {
  id: 'i1',
  start_date: '2026-12-01T07:00:00Z',
  type: 'Run',
  moving_time: 4200,
}
const RIDE: IntervalsActivity = { ...RUN, type: 'Ride' }
const SEVEN = [600, 600, 600, 600, 600, 600, 600]

// Intervals.icu's default seven Zones, as its sport settings hold them for a new Athlete.
const HEART_RATE = {
  lthr: 163,
  icu_hr_zones: [132, 145, 151, 161, 166, 172, 182],
}
const PACE = { pace_zones: [77.5, 87.7, 94.3, 100, 103.4, 111.5, 999] }
const POWER = {
  icu_power_zones: [55, 75, 90, 105, 120, 150, 999],
  icu_zone_times: [
    ...SEVEN.map((secs, index) => ({ id: `Z${index + 1}`, secs })),
    { id: 'SS', secs: 900 },
  ],
}

const timeInZones = (listed: IntervalsActivity) =>
  activityFromIntervals(listed)?.timeInZones

describe('time in zones', () => {
  it.each([
    ['heart-rate', { ...RUN, ...HEART_RATE, icu_hr_zone_times: SEVEN }],
    ['pace', { ...RUN, ...PACE, pace_zone_times: SEVEN }],
    ['power', { ...RIDE, ...POWER }],
  ])(
    "counts Intervals.icu's default %s Zones 1 and 2 easy, 3 steady and 4 to 7 hard",
    (by, listed) => {
      expect(timeInZones(listed)).toEqual({
        by,
        zones: ['easy', 'easy', 'steady', 'hard', 'hard', 'hard', 'hard'].map(
          (kind) => ({ seconds: 600, kind })
        ),
      })
    }
  )

  it("counts the Athlete's own Zones by where each sits against the Threshold", () => {
    const zones = timeInZones({
      ...RUN,
      lthr: 160,
      icu_hr_zones: [144, 156, 180],
      icu_hr_zone_times: [3000, 600, 300],
    })?.zones

    expect(zones?.map((zone) => zone.kind)).toEqual(['easy', 'steady', 'hard'])
  })

  it('goes by heart rate, then by pace for a run and power for a ride, as without a threshold heart rate', () => {
    const both = { ...HEART_RATE, icu_hr_zone_times: SEVEN, ...PACE, ...POWER }

    expect(timeInZones({ ...RIDE, ...both })?.by).toBe('heart-rate')
    expect(
      timeInZones({
        ...RIDE,
        ...both,
        icu_hr_zone_times: [0, 0, 0, 0, 0, 0, 0],
      })?.by
    ).toBe('power')
    expect(
      timeInZones({ ...RUN, ...both, pace_zone_times: SEVEN, lthr: undefined })
        ?.by
    ).toBe('pace')
  })

  it('holds none for a run with no Zones recorded, or a strength session', () => {
    const none = { by: null, zones: [] }

    expect(timeInZones(RUN)).toEqual(none)
    expect(
      timeInZones({
        ...RUN,
        type: 'WeightTraining',
        ...HEART_RATE,
        icu_hr_zone_times: SEVEN,
      })
    ).toEqual(none)
  })
})
