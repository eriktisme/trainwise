import { describe, expect, it } from 'vitest'

import { canCarry, type SportThresholds } from './thresholds'

const RIDE: SportThresholds = {
  sport: 'cycling',
  thresholdPace: null,
  thresholdPower: 248,
  thresholdHeartRate: 163,
  maxHeartRate: 182,
  paceZones: [],
  powerZones: [
    { name: 'Recovery', upTo: 55 },
    { name: null, upTo: null },
  ],
  heartRateZones: [],
  setAt: new Date('2026-09-03T18:12:00Z'),
}

describe('canCarry', () => {
  it('takes Thresholds the Update can carry to the phone', () => {
    expect(canCarry({ restingHeartRate: 48, sports: [RIDE] })).toBe(true)
  })

  it('refuses a Zone with a ceiling of zero, which would stop every Update', () => {
    const broken = {
      ...RIDE,
      powerZones: [{ name: 'Recovery', upTo: 0 }],
    }
    expect(canCarry({ restingHeartRate: 48, sports: [broken] })).toBe(false)
  })

  it('refuses a resting heart rate that is not a whole number of beats', () => {
    expect(canCarry({ restingHeartRate: 47.5, sports: [] })).toBe(false)
  })
})
