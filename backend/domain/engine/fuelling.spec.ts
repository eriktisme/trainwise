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
    ({ when, code, params }) =>
      [
        when,
        code,
        ...Object.entries(params).map(([key, value]) => `${key}=${value}`),
      ].join(' ')
  )
}

describe("a Workout's fuelling", () => {
  it('fuels a 3-hour ride with 8 gels or bananas, one every 20 minutes up to what is practised, drink and electrolytes', () => {
    expect(codesOf('cycling', 180)).toEqual([
      'before meal-before hoursLow=2 hoursHigh=3',
      'during carbohydrate-during gramsLow=60 gramsHigh=90 everyMinutes=20 practisedOnly=1 perTake=1 takes=8 items=8',
      'during drink-during millilitresLow=400 millilitresHigh=800 toThirst=1',
      'during electrolytes',
      'after recover-after',
    ])
  })

  it('fuels a 75-minute run with half a gel or banana three times, 2 to take, and drink, and no electrolytes', () => {
    expect(codesOf('running', 75)).toEqual([
      'before meal-before hoursLow=2 hoursHigh=3',
      'during carbohydrate-during gramsLow=30 gramsHigh=60 everyMinutes=20 perTake=0.5 takes=3 items=2',
      'during drink-during millilitresLow=400 millilitresHigh=800 toThirst=1',
      'after recover-after',
    ])
  })

  it('says nothing for a 45-minute run or a strength Workout', () => {
    expect(codesOf('running', 45)).toEqual([])
    if (strength === undefined) throw new Error('no strength planned')
    expect(workoutFuelling({ ...strength, minutes: 90 })).toEqual([])
  })
})
