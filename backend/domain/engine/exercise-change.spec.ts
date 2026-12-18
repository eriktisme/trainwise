import { describe, expect, it } from 'vitest'

import { input, trainingOf } from './examples'
import { exercisesOf } from './exercises'
import { withExercises } from './exercise-change'
import type { PlanInput, StrengthWorkout } from './index'
import { planSeason } from './plan-season'

const withGym = (gymAccess: boolean): PlanInput => {
  const base = input()
  return {
    ...base,
    sports: ['running', 'cycling', 'strength'],
    availability: { ...base.availability, gymAccess },
  }
}

const firstStrength = (planned: PlanInput): StrengthWorkout => {
  const found = trainingOf(planSeason(planned)).find(
    (workout): workout is StrengthWorkout => workout.kind === 'strength'
  )
  if (found === undefined) throw new Error('No strength planned')
  return found
}

const keysOf = (workout: StrengthWorkout) =>
  (exercisesOf(workout) ?? []).map((each) => each.exercise)

describe('changing the Exercises of one strength Workout', () => {
  it('swaps, adds and removes from the catalogue, prescribing each new one itself and keeping the rest as planned', () => {
    const planned = withGym(true)
    const workout = firstStrength(planned)

    const changed = withExercises(planned, workout, {
      replace: [{ from: 'split-squat', to: 'dumbbell-row' }],
      add: [],
      remove: ['calf-raise'],
    })

    if ('refused' in changed) throw new Error(changed.refused.code)
    expect(keysOf(changed)).toEqual([
      'back-squat',
      'romanian-deadlift',
      'dumbbell-row',
      'plank',
    ])
    expect(exercisesOf(changed)?.[2]).toMatchObject({
      name: 'Dumbbell row',
      hevyTemplateId: 'F1E57334',
      sets: [{ reps: 8 }, { reps: 8 }, { reps: 8 }],
      eachSide: true,
      restSeconds: 90,
    })
    expect(exercisesOf(changed)?.[0]).toEqual(exercisesOf(workout)?.[0])
    expect(changed).toMatchObject({
      date: workout.date,
      minutes: workout.minutes,
      trainingLoad: workout.trainingLoad,
    })
  })

  it.each([
    [
      'an Exercise outside the catalogue',
      true,
      { replace: [], add: ['kettlebell-swing'], remove: [] },
      'unknown-exercise',
    ],
    [
      'a mobility hold, which no strength Workout takes',
      true,
      { replace: [], add: ['hamstring-stretch'], remove: [] },
      'unknown-exercise',
    ],
    [
      'one the Workout does not hold',
      true,
      { replace: [], add: [], remove: ['push-up'] },
      'exercise-not-in-workout',
    ],
    [
      'one it already holds',
      true,
      { replace: [], add: ['plank'], remove: [] },
      'exercise-twice',
    ],
    [
      'weights without a gym',
      false,
      { replace: [], add: ['dumbbell-row'], remove: [] },
      'needs-gym',
    ],
  ])('refuses %s', (_, gym, change, code) => {
    const planned = withGym(gym)

    const changed = withExercises(planned, firstStrength(planned), change)

    expect(changed).toMatchObject({ refused: { code } })
  })
})
