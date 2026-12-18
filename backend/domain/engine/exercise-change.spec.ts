import { describe, expect, it } from 'vitest'

import { input, trainingOf } from './examples'
import { closestExercise, exercisesOf, type ListedExercise } from './exercises'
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

  // Rows of Hevy's list, as GET /v1/exercise_templates gives them.
  const listed = (
    hevyTemplateId: string,
    title: string,
    primaryMuscleGroup: string,
    equipment: string,
    type: string
  ): ListedExercise => ({
    hevyTemplateId,
    title,
    primaryMuscleGroup,
    equipment,
    type,
  })
  const LEG_PRESS = listed(
    'C7973E0E',
    'Leg Press (Machine)',
    'quadriceps',
    'machine',
    'weight_reps'
  )

  it.each([
    [LEG_PRESS, 'back-squat'],
    [
      listed(
        '3D0C7C75',
        'Goblet Squat',
        'quadriceps',
        'dumbbell',
        'weight_reps'
      ),
      'split-squat',
    ],
    [
      listed(
        'D57C2EC7',
        'Hip Thrust (Barbell)',
        'glutes',
        'barbell',
        'weight_reps'
      ),
      'single-leg-glute-bridge',
    ],
    [
      listed('C8706C80', 'Wall Sit', 'quadriceps', 'other', 'duration'),
      'plank',
    ],
    [
      listed(
        'B5D3A742',
        'Bulgarian Split Squat',
        'quadriceps',
        'dumbbell',
        'weight_reps'
      ),
      'bulgarian-split-squat',
    ],
    [
      listed('243710DE', 'Treadmill', 'cardio', 'machine', 'distance_duration'),
      null,
    ],
    [
      listed(
        '50C613D0',
        'Farmers Walk',
        'full_body',
        'other',
        'short_distance_weight'
      ),
      null,
    ],
  ])('sizes %o from the closest catalogue Exercise', (exercise, closest) => {
    expect(closestExercise(exercise)).toBe(closest)
  })

  it('brings in an Exercise from the Hevy list, sized from the closest one, with its weight from its own history', () => {
    const base = withGym(true)
    const planned: PlanInput = {
      ...base,
      strengthHistory: [
        { exercise: 'hevy:C7973E0E', kilograms: 150, reps: 5 },
        { exercise: 'back-squat', kilograms: 40, reps: 5 },
      ],
    }
    const workout = firstStrength(planned)

    const changed = withExercises(planned, workout, {
      replace: [{ from: 'back-squat', to: LEG_PRESS }],
      add: [],
      remove: [],
    })

    if ('refused' in changed) throw new Error(changed.refused.code)
    // 150 kg for 5 is 175 kg once; 6 reps with 2 in reserve is 138 kg of that, so 137.5.
    expect(exercisesOf(changed)?.[0]).toEqual({
      exercise: 'hevy:C7973E0E',
      name: 'Leg Press (Machine)',
      hevyTemplateId: 'C7973E0E',
      sets: [6, 6, 6].map((reps) => ({ reps, seconds: null })),
      eachSide: false,
      restSeconds: 180,
      weight: { kind: 'kilograms', kilograms: 137.5 },
      sizedFrom: 'back-squat',
    })
    expect(changed.reasons).toContainEqual({
      code: 'exercise-sized-from',
      params: {
        exercise: 'hevy:C7973E0E',
        title: 'Leg Press (Machine)',
        from: 'back-squat',
      },
    })

    const removed = withExercises(planned, changed, {
      replace: [],
      add: [],
      remove: ['hevy:C7973E0E'],
    })
    if ('refused' in removed) throw new Error(removed.refused.code)
    expect(removed.reasons.map(({ code }) => code)).not.toContain(
      'exercise-sized-from'
    )
  })

  it('refuses an Exercise from the Hevy list with no strength match, or one with weights without a gym', () => {
    const treadmill = listed(
      '243710DE',
      'Treadmill',
      'cardio',
      'machine',
      'distance_duration'
    )
    const planned = withGym(false)
    const workout = firstStrength(planned)

    expect(
      withExercises(planned, workout, {
        replace: [],
        add: [treadmill],
        remove: [],
      })
    ).toMatchObject({ refused: { code: 'no-strength-match' } })
    expect(
      withExercises(planned, workout, {
        replace: [],
        add: [LEG_PRESS],
        remove: [],
      })
    ).toMatchObject({
      refused: {
        code: 'needs-gym',
        params: { exercise: 'Leg Press (Machine)' },
      },
    })
  })
})
