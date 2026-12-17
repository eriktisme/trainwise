import { describe, expect, it } from 'vitest'

import {
  canCarry,
  sameThresholds,
  type SportThresholds,
  thresholdChangesOf,
} from './thresholds'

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
    expect(
      canCarry({ restingHeartRate: 48, weightKilograms: null, sports: [RIDE] })
    ).toBe(true)
  })

  it('refuses a Zone with a ceiling of zero, which would stop every Update', () => {
    const broken = {
      ...RIDE,
      powerZones: [{ name: 'Recovery', upTo: 0 }],
    }
    expect(
      canCarry({
        restingHeartRate: 48,
        weightKilograms: null,
        sports: [broken],
      })
    ).toBe(false)
  })

  it('refuses a resting heart rate that is not a whole number of beats', () => {
    expect(
      canCarry({ restingHeartRate: 47.5, weightKilograms: null, sports: [] })
    ).toBe(false)
  })
})

describe('sameThresholds', () => {
  it('finds nothing new in the same Thresholds, whatever order their Sports arrive in', () => {
    const run = { ...RIDE, sport: 'running' as const }

    expect(
      sameThresholds(
        { restingHeartRate: 48, weightKilograms: null, sports: [run, RIDE] },
        { restingHeartRate: 48, weightKilograms: null, sports: [RIDE, run] }
      )
    ).toBe(true)
  })

  it('finds nothing new in the same values with their keys in another order, as the database may return them', () => {
    const reordered = Object.fromEntries(
      Object.entries(RIDE).toReversed()
    ) as unknown as SportThresholds

    expect(
      sameThresholds(
        { restingHeartRate: 48, weightKilograms: null, sports: [RIDE] },
        { restingHeartRate: 48, weightKilograms: null, sports: [reordered] }
      )
    ).toBe(true)
  })

  it('finds a change in any value, and in Thresholds held for the first time', () => {
    const held = { restingHeartRate: 48, weightKilograms: null, sports: [RIDE] }

    expect(
      sameThresholds(held, {
        restingHeartRate: 48,
        weightKilograms: null,
        sports: [{ ...RIDE, thresholdPower: 261 }],
      })
    ).toBe(false)
    expect(sameThresholds(undefined, held)).toBe(false)
  })
})

describe('thresholdChangesOf', () => {
  const MIRRORED_AT = new Date('2026-10-01T03:30:00Z')
  const mirroring = (ride: SportThresholds) => ({
    restingHeartRate: 48,
    weightKilograms: null,
    sports: [ride],
  })
  const held = [
    {
      sport: 'cycling' as const,
      measure: 'power' as const,
      value: 248,
      setAt: new Date('2026-09-03T18:12:00Z'),
    },
    {
      sport: 'cycling' as const,
      measure: 'heart rate' as const,
      value: 163,
      setAt: new Date('2026-09-03T18:12:00Z'),
    },
  ]

  it('keeps every value held for the first time, dated when the Provider set it', () => {
    expect(thresholdChangesOf([], mirroring(RIDE), MIRRORED_AT)).toEqual(held)
  })

  it('keeps nothing when no value moved, and nothing for a value the Provider dropped', () => {
    expect(
      thresholdChangesOf(
        held,
        mirroring({ ...RIDE, thresholdHeartRate: null }),
        MIRRORED_AT
      )
    ).toEqual([])
  })

  it('keeps only the value that moved, dated by the mirroring when the Provider names no later time', () => {
    expect(
      thresholdChangesOf(
        held,
        mirroring({ ...RIDE, thresholdPower: 261 }),
        MIRRORED_AT
      )
    ).toEqual([
      { sport: 'cycling', measure: 'power', value: 261, setAt: MIRRORED_AT },
    ])
  })
})
