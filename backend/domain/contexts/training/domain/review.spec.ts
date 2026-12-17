import { describe, expect, it } from 'vitest'

import type { Comparison, StepComparison } from './comparison'
import { reasonsToReview, reviewDue } from './review'

// An easy 45-minute run, planned at 5:30 to 6:10 a kilometre and 130 to 150 beats.
const steady = (
  pace: number,
  heartRate: number,
  seconds = 45 * 60
): StepComparison => ({
  kind: 'steady',
  time: { planned: 45 * 60, done: seconds, verdict: 'on-target' },
  pace: {
    low: 330,
    high: 370,
    done: pace,
    verdict: pace < 330 ? 'over' : pace > 370 ? 'under' : 'on-target',
  },
  power: null,
  heartRate: {
    low: 130,
    high: 150,
    done: heartRate,
    verdict: heartRate < 130 ? 'under' : heartRate > 150 ? 'over' : 'on-target',
  },
  trainingLoad: null,
})

const run = (step: StepComparison): Comparison => ({
  completion: 'completed',
  time: {
    planned: 45 * 60,
    done: step.time?.done ?? 0,
    verdict: 'on-target',
  },
  trainingLoad: null,
  steps: [step],
})

const EASY = { rated: null, intended: 3 }

describe('what makes a finished Workout stand out', () => {
  it('leaves an ordinary run, on target and rated near what it intends, without a Workout Review', () => {
    expect(
      reasonsToReview(run(steady(350, 140)), { rated: 4, intended: 3 })
    ).toEqual([])
  })

  it('reviews a run for the reasons an Activity Question asks about it', () => {
    expect(reasonsToReview(run(steady(350, 140, 30 * 60)), EASY)).toEqual([
      'cut-short',
    ])
  })

  it('reviews a run at the fast end of its pace at a heart rate within its band, as a Threshold may have moved', () => {
    expect(reasonsToReview(run(steady(333, 145)), EASY)).toEqual([
      'clearly-ahead',
    ])
    expect(reasonsToReview(run(steady(320, 145)), EASY)).toEqual([
      'clearly-ahead',
    ])
  })

  it('never calls a run ahead in the middle of its band, or at a heart rate above it', () => {
    expect(reasonsToReview(run(steady(345, 145)), EASY)).toEqual([])
    expect(reasonsToReview(run(steady(333, 152)), EASY)).not.toContain(
      'clearly-ahead'
    )
  })

  it('reviews an effort rated about 3 points or more from what the Workout intends, either way', () => {
    const onTarget = run(steady(350, 140))
    expect(reasonsToReview(onTarget, { rated: 6, intended: 3 })).toEqual([
      'effort-far-from-plan',
    ])
    expect(reasonsToReview(onTarget, { rated: 4, intended: 8 })).toEqual([
      'effort-far-from-plan',
    ])
    expect(reasonsToReview(onTarget, { rated: 5, intended: 3 })).toEqual([])
    expect(reasonsToReview(onTarget, { rated: 9, intended: null })).toEqual([])
  })
})

// Waiting for an Activity Question is tested through matching, in app/matching.spec.ts.
describe('when a Workout Review may be asked for', () => {
  const day = '2027-01-04'
  it('asks for none of an Activity days old, as an Import of old training brings', () => {
    expect(reviewDue(day, '2027-01-09', null)).toBe(true)
    expect(reviewDue(day, '2027-01-10', null)).toBe(false)
  })
})
