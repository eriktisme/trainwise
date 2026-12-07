import { describe, expect, it } from 'vitest'

import {
  type ActivityFacts,
  activityEffect,
  activityEyebrow,
  activityFacts,
} from './detail'

const run: ActivityFacts = {
  sport: 'running',
  startedAt: new Date(2026, 0, 14, 18, 5),
  durationSeconds: 3372,
  distanceMeters: 10_700,
  trainingLoad: 81,
  averageHeartRate: 152.4,
  averagePower: null,
}

describe('an Activity on its own screen', () => {
  it('says its Sport, day and start above its name', () => {
    expect(activityEyebrow(run)).toBe('Run · Wednesday 14 January · 18:05')
  })

  it('shows what the device measured, in the format every screen uses', () => {
    expect(activityFacts(run)).toEqual([
      { label: 'Time', value: '56 min' },
      { label: 'Distance', value: '10.7 km' },
      { label: 'Pace', value: '5:15 /km' },
      { label: 'Average heart rate', value: '152 bpm' },
      { label: 'Load', value: '81' },
    ])
  })

  it('leaves out what was not measured, such as the distance of a strength session', () => {
    expect(
      activityFacts({
        ...run,
        sport: 'strength',
        distanceMeters: null,
        averageHeartRate: null,
        trainingLoad: 24.6,
      })
    ).toEqual([
      { label: 'Time', value: '56 min' },
      { label: 'Load', value: '25' },
    ])
  })

  it('gives a ride its power and no pace', () => {
    expect(
      activityFacts({ ...run, sport: 'cycling', averagePower: 167.5 })
    ).toEqual([
      { label: 'Time', value: '56 min' },
      { label: 'Distance', value: '10.7 km' },
      { label: 'Average heart rate', value: '152 bpm' },
      { label: 'Average power', value: '168 W' },
      { label: 'Load', value: '81' },
    ])
  })

  it('says what it did to Fitness and Fatigue', () => {
    // 81 × (1 - e^(-1/42)) = 1.91 and 81 × (1 - e^(-1/7)) = 10.78.
    expect(activityEffect(run)).toEqual({
      shown: 'Fitness +1.9 · Fatigue +11',
      spoken: 'It added 1.9 to your Fitness and 11 to your Fatigue.',
    })
    expect(activityEffect({ ...run, trainingLoad: null })).toBeUndefined()
  })
})
