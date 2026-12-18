import { describe, expect, it } from 'vitest'

import { input, workoutsOf } from './examples'
import { workoutFuelling } from './fuelling'
import type { EnduranceWorkout, StrengthWorkout } from './plan'
import { planSeason } from './plan-season'

const planned = workoutsOf(
  planSeason(input({ sports: ['running', 'cycling', 'strength'] }))
)
const endurance = planned.find(
  (each): each is EnduranceWorkout =>
    each.kind !== 'strength' && each.kind !== 'goal-event'
)
const strength = planned.find(
  (each): each is StrengthWorkout => each.kind === 'strength'
)

const codesOf = (
  sport: EnduranceWorkout['sport'],
  minutes: number
): string[] => {
  if (endurance === undefined) throw new Error('no run or ride planned')
  return workoutFuelling({ ...endurance, sport, minutes }).map(
    ({ when, code, params }) => [when, code, ...Object.values(params)].join(' ')
  )
}

describe("a Workout's fuelling", () => {
  it('fuels a 3-hour ride with carbohydrate up to what is practised, drink and electrolytes', () => {
    expect(codesOf('cycling', 180)).toEqual([
      'before meal-before 2 3',
      'during carbohydrate-during 60 90 20 1',
      'during drink-during 400 800 1',
      'during electrolytes',
      'after recover-after',
    ])
  })

  it('fuels a 75-minute run with carbohydrate and drink, and no electrolytes', () => {
    expect(codesOf('running', 75)).toEqual([
      'before meal-before 2 3',
      'during carbohydrate-during 30 60 20',
      'during drink-during 400 800 1',
      'after recover-after',
    ])
  })

  it('says nothing for a 45-minute run or a strength Workout', () => {
    expect(codesOf('running', 45)).toEqual([])
    if (strength === undefined) throw new Error('no strength planned')
    expect(workoutFuelling({ ...strength, minutes: 90 })).toEqual([])
  })
})
