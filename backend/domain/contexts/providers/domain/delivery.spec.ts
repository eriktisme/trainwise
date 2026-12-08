import { describe, expect, it } from 'vitest'

import type { EnduranceWorkout, Step } from '@/domain/engine'

import { workoutText } from './delivery'

const step = (
  kind: Step['kind'],
  minutes: number,
  targets: Partial<Step['targets']>
): Step => ({
  kind,
  minutes,
  intensity: 'threshold',
  targets: { power: null, pace: null, heartRate: null, zone: null, ...targets },
})

const workout = (
  sport: EnduranceWorkout['sport'],
  targets: Partial<Step['targets']>
): EnduranceWorkout => ({
  kind: 'hard',
  date: '2027-01-05',
  sport,
  template: sport === 'running' ? 'threshold-run' : 'threshold-ride',
  minutes: 59,
  trainingLoad: 70,
  warmUp: step('warm-up', 15, targets),
  main: {
    repeats: 3,
    work: step('work', 8, targets),
    recovery: step('recovery', 2, targets),
  },
  coolDown: step('cool-down', 10, targets),
  reasons: [],
})

// The steps the watch shows come from this text, in Intervals.icu's Workout Builder syntax.
describe("a Workout's steps for Intervals.icu", () => {
  it('give a ride its watts and repeats as a block', () => {
    expect(
      workoutText(workout('cycling', { power: { low: 238, high: 263 } }))
    ).toBe(
      [
        '- Warmup 15m 238-263w',
        '',
        'Main set 3x',
        '- Work 8m 238-263w',
        '- Recovery 2m 238-263w',
        '',
        '- Cooldown 10m 238-263w',
      ].join('\n')
    )
  })

  it('give a run its pace per kilometre, and a heart-rate Zone where no pace is known', () => {
    const paced = workoutText(
      workout('running', { pace: { low: 245, high: 258 } })
    )
    const byHeart = workoutText(
      workout('running', {
        heartRate: { low: 160, high: 168 },
        zone: { kind: 'heart-rate', number: 4, name: null },
      })
    )

    expect(paced.split('\n')[0]).toBe('- Warmup 15m 4:05/km-4:18/km Pace')
    expect(byHeart.split('\n')[0]).toBe('- Warmup 15m Z4 HR')
  })
})
