import { describe, expect, it } from 'vitest'

import {
  heartRateBandsOf,
  type SportValues,
  thresholdLinesOf,
  thresholdsToCheck,
  type ZoneBand,
  zoneBandsOf,
} from './describe'

const RIDE: SportValues = {
  sport: 'cycling',
  thresholdPace: null,
  thresholdPower: 248,
  thresholdHeartRate: 163,
  maxHeartRate: 182,
  paceZones: [],
  heartRateZones: [
    { name: 'Recovery', upTo: 137 },
    { name: 'Aerobic', upTo: 151 },
    { name: null, upTo: null },
  ],
  powerZones: [
    { name: 'Recovery', upTo: 55 },
    { name: 'Endurance', upTo: 75 },
    { name: 'Tempo', upTo: 90 },
    { name: 'Threshold', upTo: 105 },
    { name: null, upTo: null },
  ],
  setAt: new Date('2026-09-03T18:12:00Z'),
}

const RUN: SportValues = {
  sport: 'running',
  thresholdPace: 1000 / 278,
  thresholdPower: null,
  thresholdHeartRate: 171,
  maxHeartRate: null,
  paceZones: [
    { name: 'Zone 1', upTo: 77.5 },
    { name: 'Zone 2', upTo: 87.7 },
    { name: 'Zone 3', upTo: null },
  ],
  powerZones: [],
  heartRateZones: [],
  setAt: null,
}

const ends = (bands: readonly ZoneBand[]) =>
  bands.map(({ badge, from, to }) => [badge, from, to])

describe('zoneBandsOf', () => {
  it("starts each power zone one watt above the top of the zone below, Intervals.icu's top belonging to its zone", () => {
    expect(ends(zoneBandsOf(RIDE))).toEqual([
      ['Z1', null, 136],
      ['Z2', 137, 186],
      ['Z3', 187, 223],
      ['Z4', 224, 260],
      ['Z5', 261, null],
    ])
  })

  it('starts each pace zone one second a kilometre faster than the zone below', () => {
    expect(ends(zoneBandsOf(RUN))).toEqual([
      ['Z1', null, 359],
      ['Z2', 358, 317],
      ['Z3', 316, null],
    ])
  })

  it('takes the badge from a name such as "Zone 5a", and keeps any other name beside the place', () => {
    const named = zoneBandsOf({
      ...RIDE,
      powerZones: [
        { name: 'Zone 5a', upTo: 110 },
        { name: 'Sweet spot', upTo: null },
      ],
    })
    expect(named.map(({ badge, name }) => [badge, name])).toEqual([
      ['Z5a', null],
      ['Z2', 'Sweet spot'],
    ])
  })

  it('says each band in words for VoiceOver, naming an unnamed zone once', () => {
    const [, second] = zoneBandsOf(RUN)
    expect(second?.spokenName).toBe('Zone 2')
    expect(second?.spokenRange).toBe(
      '5 minutes 17 seconds to 5 minutes 58 seconds per kilometre'
    )
  })

  it('gives no bands without a threshold to set them from', () => {
    expect(zoneBandsOf({ ...RIDE, thresholdPower: null })).toEqual([])
  })
})

describe('heartRateBandsOf', () => {
  it('gives each heart rate zone its band in beats per minute, straight from Intervals.icu', () => {
    expect(ends(heartRateBandsOf(RIDE))).toEqual([
      ['Z1', null, 137],
      ['Z2', 138, 151],
      ['Z3', 152, null],
    ])
  })
})

describe('thresholdLinesOf', () => {
  it('reads each Threshold in its unit, leaving out one Intervals.icu does not have', () => {
    expect(
      thresholdLinesOf(RUN).map(({ label, value }) => [label, value])
    ).toEqual([
      ['Threshold pace', '4:38\u00a0/\u2060km'],
      ['Threshold heart rate', '171 bpm'],
    ])
  })
})

describe('thresholdsToCheck', () => {
  it('lists pace and power first, then the heart rates, each named by its Sport', () => {
    expect(
      thresholdsToCheck([RUN, RIDE]).map(({ label, value }) => [label, value])
    ).toEqual([
      ['Run threshold pace', '4:38\u00a0/\u2060km'],
      ['Ride threshold power', '248 W'],
      ['Run threshold heart rate', '171 bpm'],
      ['Ride threshold heart rate', '163 bpm'],
    ])
  })
})
