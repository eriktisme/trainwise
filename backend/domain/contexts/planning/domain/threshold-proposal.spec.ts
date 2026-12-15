import { describe, expect, it } from 'vitest'

import type { MirroredThresholds } from '@/domain/contexts/athletes'
import { likelyThresholds } from '@/domain/engine'

import { thresholdsInputFrom } from './threshold-proposal'

// Threshold power 250 W, so a best 20 minutes of 300 W shows 285 W, past the smallest move.
const thresholds: MirroredThresholds = {
  restingHeartRate: null,
  weightKilograms: null,
  mirroredAt: new Date('2027-03-01T00:00:00Z'),
  sports: [
    {
      sport: 'cycling',
      thresholdPace: null,
      thresholdPower: 250,
      thresholdHeartRate: null,
      maxHeartRate: null,
      paceZones: [],
      powerZones: [],
      heartRateZones: [],
      setAt: null,
    },
  ],
}

const ride = (startedAt: string) => ({
  id: `ride-${startedAt}`,
  sport: 'cycling',
  startedAt: new Date(startedAt),
  best20MinutePower: 300,
  paceByHeartRate: null,
})

describe('the evidence for a Threshold Proposal', () => {
  it('counts two rides on one of a Sydney Athlete’s days as one day, though they fall on two UTC days', () => {
    const rides = [
      ride('2027-02-20T08:00:00Z'),
      // 06:00 and 18:00 on Tuesday 2 March in Sydney, Monday and Tuesday in UTC.
      ride('2027-03-01T19:00:00Z'),
      ride('2027-03-02T07:00:00Z'),
    ]

    expect(
      likelyThresholds(
        thresholdsInputFrom('2027-03-03', thresholds, rides, 'Australia/Sydney')
      )
    ).toEqual([])
  })
})
