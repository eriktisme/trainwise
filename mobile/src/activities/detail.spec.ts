import { describe, expect, it } from 'vitest'

import {
  type ActivityFacts,
  activityEffect,
  activityEyebrow,
  activityFacts,
  activitySource,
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
    expect(activityEyebrow(run, new Date(2026, 0, 20))).toBe(
      'Run · Wednesday 14 January · 18:05'
    )
    expect(activityEyebrow(run, new Date(2027, 0, 20))).toBe(
      'Run · Wednesday 14 January 2026 · 18:05'
    )
  })

  it('shows what the device measured, in the format every screen uses', () => {
    expect(activityFacts(run)).toEqual([
      { label: 'Time', value: '56 min' },
      { label: 'Distance', value: '10.7 km' },
      { label: 'Pace', value: '5:15\u00a0/\u2060km' },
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

  it("adds the climb and a ride's best 20 minutes, but never a flat route's nothing", () => {
    expect(
      activityFacts({
        ...run,
        sport: 'cycling',
        averageHeartRate: null,
        best20MinutePower: 236.4,
        elevationGainMeters: 612,
      })
    ).toEqual([
      { label: 'Time', value: '56 min' },
      { label: 'Distance', value: '10.7 km' },
      { label: 'Best 20 min power', value: '236 W' },
      { label: 'Climb', value: '612 m' },
      { label: 'Load', value: '81' },
    ])
    expect(
      activityFacts({ ...run, elevationGainMeters: 0.4 }).map((f) => f.label)
    ).not.toContain('Climb')
  })

  it('says where it came from, naming the device when the Provider knew it', () => {
    expect(
      activitySource({
        ...run,
        provider: 'intervals.icu',
        deviceName: 'Garmin Forerunner 965',
      })
    ).toBe('From Garmin Forerunner 965 via Intervals.icu')
    expect(
      activitySource({ ...run, provider: 'intervals.icu', deviceName: null })
    ).toBe('From Intervals.icu')
    expect(activitySource({ ...run, provider: 'hevy', deviceName: null })).toBe(
      'From Hevy'
    )
    expect(activitySource({ ...run, provider: null })).toBeUndefined()
  })

  it('says what it did to Fitness and Fatigue', () => {
    // 81 × (1 - e^(-1/42)) = 1.91 and 81 × (1 - e^(-1/7)) = 10.78.
    expect(activityEffect(run)).toEqual({
      shown: 'Fitness +1.9 · Fatigue +11',
      spoken: 'It added 1.9 to your Fitness and 11 to your Fatigue.',
    })
    expect(activityEffect({ ...run, trainingLoad: null })).toBeUndefined()
  })

  it('says a tiny load added almost nothing, rather than an empty number', () => {
    // 2 × 0.0235 = 0.05, which rounds to 0.0; 2 × 0.1331 = 0.27.
    expect(activityEffect({ ...run, trainingLoad: 2 })).toEqual({
      shown: 'Fitness almost unchanged · Fatigue +0.3',
      spoken:
        'It added almost nothing to your Fitness and 0.3 to your Fatigue.',
    })
  })
})
