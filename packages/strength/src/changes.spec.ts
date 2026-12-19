import { describe, expect, it } from 'vitest'

import type { ListedExercise } from './catalogue'
import {
  closeMatches,
  editExercises,
  type ExerciseEdit,
  fitsWeek,
  mostThatFits,
  sessionLoad,
  sizedFor,
  type StrengthExercise,
  unchanged,
} from './changes'
import { rangeOf, withinRange } from './ranges'
import { STRENGTH_SESSIONS } from './sessions'

const LEG_PRESS: ListedExercise = {
  hevyTemplateId: 'C7973E0E',
  title: 'Leg Press (Machine)',
  type: 'weight_reps',
  primaryMuscleGroup: 'quadriceps',
  equipment: 'machine',
}
const TREADMILL: ListedExercise = {
  hevyTemplateId: '243710DE',
  title: 'Treadmill',
  type: 'distance_duration',
  primaryMuscleGroup: 'cardio',
  equipment: 'machine',
}
const SPLIT_SQUAT: ListedExercise = {
  hevyTemplateId: '20C1A3CB',
  title: 'Split Squat (Dumbbell)',
  type: 'weight_reps',
  primaryMuscleGroup: 'quadriceps',
  equipment: 'dumbbell',
}
const LIST = [LEG_PRESS, TREADMILL, SPLIT_SQUAT]

const planned: StrengthExercise[] = STRENGTH_SESSIONS[
  'strength-endurance'
].exercises.map(({ exercise, sets, set, eachSide, restSeconds }) => ({
  exercise,
  name: exercise,
  sets,
  set,
  eachSide,
  restSeconds,
  weighted: exercise !== 'plank',
}))

const context = {
  listed: (id: string) => LIST.find((each) => each.hevyTemplateId === id),
  gymAccess: true,
}

const asPlanned = (): ExerciseEdit[] =>
  planned.map(({ exercise }) => unchanged(exercise))

const editing = (at: number, edit: Partial<ExerciseEdit>): ExerciseEdit[] =>
  asPlanned().map((each, i) => (i === at ? { ...each, ...edit } : each))

describe('the ranges', () => {
  it('hold every sets and reps a strength template prescribes', () => {
    const outside = Object.values(STRENGTH_SESSIONS)
      .flatMap(({ exercises }) => exercises)
      .filter(({ exercise, sets, set }) => {
        const range = rangeOf(exercise)
        return (
          range === null ||
          !withinRange(range, { sets, each: set.reps ?? set.seconds })
        )
      })

    expect(outside).toEqual([])
  })
})

describe('changing a strength Workout', () => {
  it('sizes a swap from the closest catalogue Exercise, as the Coach’s changes are', () => {
    const edited = editExercises(
      planned,
      45,
      editing(0, { to: 'C7973E0E' }),
      context
    )

    expect(Array.isArray(edited) && edited[0]?.exercise).toEqual(
      sizedFor(LEG_PRESS, 45)
    )
    expect(sizedFor(LEG_PRESS, 45)).toMatchObject({
      exercise: 'hevy:C7973E0E',
      sets: 3,
      set: { reps: 6, seconds: null },
      restSeconds: 180,
      sizedFrom: 'back-squat',
    })
  })

  it.each([
    ['one missing from the list', { to: 'gone' }, 'not-in-list'],
    ['cardio', { to: '243710DE' }, 'not-strength'],
    ['one the Workout holds', { to: '20C1A3CB' }, 'already-in-workout'],
    ['sets above the range', { sets: 5 }, 'out-of-range'],
    ['reps below the range', { each: 3 }, 'out-of-range'],
  ] as const)('refuses %s', (_, edit, code) => {
    expect(editExercises(planned, 45, editing(0, edit), context)).toMatchObject(
      { refused: { code } }
    )
  })

  it('refuses a weighted swap without a gym', () => {
    expect(
      editExercises(planned, 45, editing(0, { to: 'C7973E0E' }), {
        ...context,
        gymAccess: false,
      })
    ).toMatchObject({ refused: { code: 'needs-gym' } })
  })

  it('refuses edits that no longer name each planned Exercise once', () => {
    expect(
      editExercises(planned, 45, asPlanned().slice(1), context)
    ).toMatchObject({ refused: { code: 'exercises-moved-on' } })
  })

  it('offers close matches a strength session holds, without what the Workout already has or weights without a gym', () => {
    const GOBLET_SQUAT: ListedExercise = {
      hevyTemplateId: '3D0C7C75',
      title: 'Goblet Squat',
      type: 'weight_reps',
      primaryMuscleGroup: 'quadriceps',
      equipment: 'dumbbell',
    }
    const list = [...LIST, GOBLET_SQUAT]
    const titles = (gymAccess: boolean) =>
      closeMatches(
        list,
        planned[0]!,
        45,
        { gymAccess, inWorkout: planned.map(({ exercise }) => exercise) },
        3
      ).map(({ listed }) => listed.title)

    expect(titles(true)).toEqual(['Leg Press (Machine)', 'Goblet Squat'])
    expect(titles(false)).toEqual([])
  })

  it('keeps the order the Athlete put them in', () => {
    const edited = editExercises(planned, 45, asPlanned().reverse(), context)

    expect(
      Array.isArray(edited) && edited.map((each) => each.exercise.exercise)
    ).toEqual(planned.map(({ exercise }) => exercise).reverse())
  })
})

describe('the session’s load', () => {
  it('grows with the work a change of sets and reps adds, and stays for a swap', () => {
    const more = editExercises(
      planned,
      45,
      editing(0, { sets: 4, each: 8 }),
      context
    )
    const swapped = editExercises(
      planned,
      45,
      editing(0, { to: 'C7973E0E' }),
      context
    )

    expect(Array.isArray(more) && sessionLoad(30, more)).toBe(35)
    expect(Array.isArray(swapped) && sessionLoad(30, swapped)).toBe(30)
  })

  it('refuses more load past the Week’s limit, never less', () => {
    const week = { limit: 100, trainingLoad: 96 }

    expect(fitsWeek(week, 30, 35)).toBe(false)
    expect(fitsWeek(week, 30, 34)).toBe(true)
    expect(fitsWeek({ limit: 100, trainingLoad: 120 }, 30, 28)).toBe(true)
  })

  it('says the most of the asked sets and reps that fits', () => {
    const edited = editExercises(planned, 45, asPlanned(), context)
    if (!Array.isArray(edited)) throw new Error('refused')

    expect(
      mostThatFits({ limit: 98, trainingLoad: 95 }, 30, edited, 0, {
        sets: 4,
        each: 8,
      })
    ).toEqual({ sets: 4, each: 7 })
    expect(
      mostThatFits({ limit: 95, trainingLoad: 95 }, 30, edited, 0, {
        sets: 4,
        each: 8,
      })
    ).toBeNull()
  })
})
