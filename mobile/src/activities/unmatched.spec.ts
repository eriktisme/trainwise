import type { PlannedWorkout } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { answerChoices, replaceableWorkout } from './unmatched'

const workout = (
  id: string,
  date: string,
  sport: PlannedWorkout['sport'],
  kind = 'easy'
): PlannedWorkout => ({
  id,
  date,
  sport,
  kind,
  template: sport === 'cycling' ? 'endurance-ride' : 'easy-run',
  minutes: 45,
  trainingLoad: 30,
  goalEventId: null,
  intervals: null,
  zone: 2,
})

const SAME_DAY = '0193a1b2-0000-7000-8000-0000000000b1'
const TWO_DAYS = '0193a1b2-0000-7000-8000-0000000000b2'
const RUN = '0193a1b2-0000-7000-8000-0000000000b3'
const FAR = '0193a1b2-0000-7000-8000-0000000000b4'

const RIDE = { sport: 'cycling', day: '2026-12-10' } as const

describe('the Workout an unmatched Activity may have replaced', () => {
  it('is the nearest of its Sport, the same day first', () => {
    const plan = [
      workout(TWO_DAYS, '2026-12-08', 'cycling'),
      workout(RUN, '2026-12-10', 'running'),
      workout(SAME_DAY, '2026-12-10', 'cycling'),
    ]

    expect(replaceableWorkout(RIDE, plan, new Set())?.id).toBe(SAME_DAY)
    expect(replaceableWorkout(RIDE, plan, new Set([SAME_DAY]))?.id).toBe(
      TWO_DAYS
    )
  })

  it('is none beyond a week, or when the only one is a Goal Event, which is raced', () => {
    const plan = [
      workout(FAR, '2026-12-18', 'cycling'),
      workout(SAME_DAY, '2026-12-10', 'cycling', 'goal-event'),
    ]

    expect(replaceableWorkout(RIDE, plan, new Set())).toBeUndefined()
  })

  it('is never a later Workout, which answering would mark done early', () => {
    const plan = [
      workout(TWO_DAYS, '2026-12-07', 'cycling'),
      workout(FAR, '2026-12-11', 'cycling'),
    ]

    expect(replaceableWorkout(RIDE, plan, new Set())?.id).toBe(TWO_DAYS)
  })
})

describe('the answers an unmatched Activity offers', () => {
  it('offers to name the Workout it replaced only when there is one', () => {
    const named = answerChoices('cycling', {
      workout: {
        id: SAME_DAY,
        date: '2026-12-10',
        title: 'Endurance ride',
        minutes: 45,
      },
      weekday: 'Thursday',
    })

    expect(named.map(({ value }) => value)).toEqual([
      'replaced',
      'extra',
      'not-training',
    ])
    // Named by its day, so the Athlete knows which one they are giving up.
    expect(named[0]?.title).toContain("Thursday's endurance ride")
    expect(
      answerChoices('cycling', undefined).map(({ value }) => value)
    ).toEqual(['extra', 'not-training'])
  })
})
