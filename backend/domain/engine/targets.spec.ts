import { describe, expect, it } from 'vitest'

import { codesOf, input, THRESHOLDS, trainingOf } from './examples'
import { planSeason } from './plan-season'
import { targetsFor } from './targets'

describe('targets from the Athlete’s Zones', () => {
  it('sets an easy ride in watts from the threshold power, inside the Athlete’s own endurance Zone', () => {
    expect(targetsFor('cycling', 'endurance', THRESHOLDS[1])).toEqual({
      power: { low: 140, high: 188 },
      pace: null,
      heartRate: { low: 134, high: 147 },
      zone: { kind: 'power', number: 2, name: 'Endurance' },
    })
  })

  it('sets threshold running as a pace a little either side of the threshold pace', () => {
    // 4 m/s is 4:10 a kilometre.
    expect(targetsFor('running', 'threshold', THRESHOLDS[0])).toMatchObject({
      pace: { low: 245, high: 260 },
      zone: { kind: 'pace', number: 4 },
    })
  })

  it('plans by feel, and says so, for a Sport with no Threshold', () => {
    const plan = planSeason(input({ thresholds: [] }))
    const workout = trainingOf(plan).find((w) => w.kind === 'easy')

    expect(workout).toBeDefined()
    expect(codesOf(workout?.reasons ?? [])).toContain('no-threshold')
  })
})
