import { describe, expect, it } from 'vitest'

import { input, trainingOf } from './examples'
import { exercisesOf } from './exercises'
import type { Exercise, Lift, StrengthWorkout, Weight } from './index'
import { planSeason } from './plan-season'

const strengthOf = (
  strengthHistory?: readonly Lift[]
): (readonly Exercise[])[] => {
  const base = input()
  const plan = planSeason({
    ...base,
    availability: { ...base.availability, gymAccess: true },
    strengthHistory,
  })
  return trainingOf(plan)
    .filter(
      (workout): workout is StrengthWorkout => workout.kind === 'strength'
    )
    .map((workout) => exercisesOf(workout) ?? [])
}

// The weight of the 3 x 6 back squat of `strength-endurance`.
const squatWeight = (history: readonly Lift[]): Weight | null | undefined =>
  strengthOf(history)
    .flat()
    .find(
      (each) =>
        each.exercise === 'back-squat' &&
        each.sets.length === 3 &&
        each.sets[0]?.reps === 6
    )?.weight

const squats = (sets: readonly (readonly [number, number])[]): Lift[] =>
  sets.map(([kilograms, reps]) => ({ exercise: 'back-squat', kilograms, reps }))

const CUE = { kind: 'reps-in-reserve', reps: 2 }

describe('strength exercises', () => {
  it('describes each exercise as sets of reps or seconds, with its Hevy exercise and rest', () => {
    const [workout] = strengthOf()

    expect(workout?.[0]).toEqual({
      exercise: 'back-squat',
      name: 'Back squat',
      hevyTemplateId: 'D04AC939',
      sets: [6, 6, 6].map((reps) => ({ reps, seconds: null })),
      eachSide: false,
      restSeconds: 180,
      weight: { kind: 'reps-in-reserve', reps: 2 },
    })
    expect(workout?.at(-1)).toMatchObject({
      exercise: 'plank',
      sets: [40, 40, 40].map((seconds) => ({ reps: null, seconds })),
      weight: null,
    })
  })

  it('asks for two reps in reserve on every weighted exercise while there is no history', () => {
    const weights = strengthOf().flatMap((workout) =>
      workout.flatMap((each) => (each.weight === null ? [] : [each.weight]))
    )

    expect(weights.length).toBeGreaterThan(0)
    expect(new Set(weights.map((each) => JSON.stringify(each)))).toEqual(
      new Set([JSON.stringify({ kind: 'reps-in-reserve', reps: 2 })])
    )
  })

  it('sets the weight from the best set the Athlete lifted, leaving two reps in reserve, to the plate below', () => {
    // 100 kg for 5 with 2 in reserve is about 123 kg once; 6 reps with 2 in reserve is 97 kg of that, so 95.
    expect(
      squatWeight([
        ...squats([
          [100, 5],
          [80, 5],
        ]),
        { exercise: 'leg-press', kilograms: 200, reps: 10 },
      ])
    ).toEqual({ kind: 'kilograms', kilograms: 95 })
    expect(
      strengthOf(squats([[100, 5]]))
        .flat()
        .find((each) => each.exercise === 'romanian-deadlift')?.weight
    ).toEqual(CUE)
  })

  it('estimates only from what a set says about the heaviest weight, never past the heaviest lifted', () => {
    // A single is taken as it is: 100 / (1 + 8 / 30) is 79, so 77.5.
    expect(squatWeight(squats([[100, 1]]))).toEqual({
      kind: 'kilograms',
      kilograms: 77.5,
    })
    // 25 light reps would estimate more than the 80 kg for 3 does.
    expect(
      squatWeight(
        squats([
          [80, 3],
          [60, 25],
        ])
      )
    ).toEqual({ kind: 'kilograms', kilograms: 72.5 })
    // 100 kg for 10 estimates 105 kg for 6, more than was ever lifted.
    expect(squatWeight(squats([[100, 10]]))).toEqual({
      kind: 'kilograms',
      kilograms: 100,
    })
  })

  it('never plans a lighter weight after a set done as planned, on any plates', () => {
    const planned = ['back-squat', 'split-squat', 'calf-raise'] as const
    for (const exercise of planned)
      for (const kilograms of [9.0718, 20, 81, 97.5, 100, 102.3])
        for (const plannedNow of strengthOf()
          .flat()
          .filter((each) => each.exercise === exercise)) {
          const { reps } = plannedNow.sets[0]!
          const next = strengthOf([
            { exercise, kilograms, reps: reps! },
            // A lighter set of fewer reps, such as a drop, changes nothing.
            { exercise, kilograms: kilograms / 2, reps: 4 },
          ])
            .flat()
            .filter(
              (each) =>
                each.exercise === exercise && each.sets[0]?.reps === reps
            )
          for (const { weight } of next)
            expect(weight).toEqual({ kind: 'kilograms', kilograms })
        }
  })

  it('falls back to the cue when no set says anything: no weight, a negative one, no reps or too many', () => {
    for (const set of [
      [0, 5],
      [-20, 5],
      [100, 0],
      [60, 15],
    ] as const)
      expect(squatWeight(squats([set]))).toEqual(CUE)
  })
})
