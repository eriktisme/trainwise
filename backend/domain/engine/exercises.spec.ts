import { describe, expect, it } from 'vitest'

import { input, trainingOf } from './examples'
import type { Lift, StrengthWorkout } from './index'
import { planSeason } from './plan-season'

const strengthOf = (strengthHistory?: readonly Lift[]): StrengthWorkout[] => {
  const base = input()
  const plan = planSeason({
    ...base,
    availability: { ...base.availability, gymAccess: true },
    strengthHistory,
  })
  return trainingOf(plan).filter(
    (workout): workout is StrengthWorkout => workout.kind === 'strength'
  )
}

describe('strength exercises', () => {
  it('describes each exercise as sets of reps or seconds, with its Hevy exercise and rest', () => {
    const [workout] = strengthOf()

    expect(workout?.exercises[0]).toEqual({
      exercise: 'back-squat',
      name: 'Back squat',
      hevyTemplateId: 'D04AC939',
      sets: [6, 6, 6].map((reps) => ({ reps, seconds: null })),
      eachSide: false,
      restSeconds: 180,
      weight: { kind: 'reps-in-reserve', reps: 2 },
    })
    expect(workout?.exercises.at(-1)).toMatchObject({
      exercise: 'plank',
      sets: [40, 40, 40].map((seconds) => ({ reps: null, seconds })),
      weight: null,
    })
  })

  it('asks for two reps in reserve on every weighted exercise while there is no history', () => {
    const weights = strengthOf().flatMap((workout) =>
      workout.exercises.flatMap((each) =>
        each.weight === null ? [] : [each.weight]
      )
    )

    expect(weights.length).toBeGreaterThan(0)
    expect(new Set(weights.map((each) => JSON.stringify(each)))).toEqual(
      new Set([JSON.stringify({ kind: 'reps-in-reserve', reps: 2 })])
    )
  })

  it('sets the weight from the best set the Athlete lifted, leaving two reps in reserve, to the plate below', () => {
    const squats = strengthOf([
      { exercise: 'back-squat', kilograms: 100, reps: 5 },
      { exercise: 'back-squat', kilograms: 80, reps: 5 },
      { exercise: 'leg-press', kilograms: 200, reps: 10 },
    ]).flatMap((workout) =>
      workout.exercises.filter((each) => each.exercise === 'back-squat')
    )

    // 100 kg for 5 is about 117 kg once; 6 reps with 2 in reserve is 92 kg of that, so 90.
    expect(
      squats.find((each) => each.sets.length === 3 && each.sets[0]?.reps === 6)
        ?.weight
    ).toEqual({ kind: 'kilograms', kilograms: 90 })
    expect(
      strengthOf([{ exercise: 'back-squat', kilograms: 100, reps: 5 }])
        .flatMap((workout) => workout.exercises)
        .find((each) => each.exercise === 'romanian-deadlift')?.weight
    ).toEqual({ kind: 'reps-in-reserve', reps: 2 })
  })
})
