import { describe, expect, it } from 'vitest'

import type { ActivityInterval } from './activity'
import { compare, type DoneActivity } from './comparison'
import type { PlannedStep, PlannedWorkout } from './workout'

const step = (
  kind: PlannedStep['kind'],
  minutes: number,
  pace: PlannedStep['pace']
): PlannedStep => ({
  kind,
  seconds: minutes * 60,
  pace,
  power: null,
  heartRate: null,
  trainingLoad: minutes,
})

const EASY = { low: 330, high: 370 }
const THRESHOLD = { low: 250, high: 262 }

// 15 minutes easy, three 6-minute repeats at threshold with 2 minutes easy between, 10 minutes easy.
const thresholdRun: PlannedWorkout = {
  id: 'w-threshold',
  date: '2027-01-05',
  movedFrom: null,
  swappedWith: null,
  sport: 'running',
  seconds: 47 * 60,
  trainingLoad: 60,
  steps: [
    step('warm-up', 15, EASY),
    step('work', 6, THRESHOLD),
    step('recovery', 2, EASY),
    step('work', 6, THRESHOLD),
    step('recovery', 2, EASY),
    step('work', 6, THRESHOLD),
    step('cool-down', 10, EASY),
  ],
}

const part = (
  kind: ActivityInterval['kind'],
  minutes: number,
  secondsPerKm: number
): ActivityInterval => ({
  kind,
  seconds: minutes * 60,
  distanceMeters: Math.round(((minutes * 60) / secondsPerKm) * 1000),
  averageHeartRate: null,
  averagePower: null,
  trainingLoad: null,
})

const done = (intervals: ActivityInterval[] | null): DoneActivity => ({
  seconds: 47 * 60,
  distanceMeters: 9000,
  averageHeartRate: 150,
  averagePower: null,
  trainingLoad: 61,
  intervals,
})

describe('comparing an Activity with its Workout', () => {
  it('judges each repeat by the part Intervals.icu told apart for it', () => {
    const comparison = compare(
      thresholdRun,
      done([
        part('recovery', 15, 350),
        part('work', 6, 255),
        part('recovery', 2, 360),
        part('work', 6, 270),
        part('recovery', 2, 360),
        part('work', 6, 245),
        part('recovery', 10, 350),
      ])
    )

    expect(
      comparison.steps
        ?.filter((each) => each.kind === 'work')
        .map((each) => each.pace?.verdict)
    ).toEqual(['on-target', 'under', 'over'])
  })

  it('calls a Workout with a repeat left out partly completed, and that repeat not done', () => {
    const comparison = compare(
      thresholdRun,
      done([
        part('recovery', 15, 350),
        part('work', 6, 255),
        part('recovery', 4, 360),
        part('work', 6, 255),
        part('recovery', 16, 350),
      ])
    )

    expect(comparison.completion).toBe('partly-completed')
    expect(comparison.steps?.at(-2)).toMatchObject({ kind: 'work', time: null })
  })

  it('compares only the whole Workout when the Activity came without its parts', () => {
    const comparison = compare(thresholdRun, done(null))

    expect(comparison).toMatchObject({
      completion: 'completed',
      trainingLoad: { planned: 60, done: 61, verdict: 'on-target' },
      steps: null,
    })
  })
})
