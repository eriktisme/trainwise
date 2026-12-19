import type { PlannedExercise } from '@repo/contracts'
import { unchanged } from '@repo/strength'
import { describe, expect, it } from 'vitest'

import { week, workout } from '@/plan/fixtures'

import { type ChangeFacts, changeExercises, keyOf } from './changes'
import { baseOfExercises, withExerciseChanges } from './overlay'
import { changeNotes, exerciseSheet, swapped, undoAt } from './sheet'

const lift = (
  exercise: string,
  sets: number,
  reps: number,
  restSeconds = 180
): PlannedExercise => ({
  exercise,
  sets,
  reps,
  seconds: null,
  eachSide: false,
  restSeconds,
  kilograms: null,
  repsInReserve: 2,
})

const PLANNED = [
  lift('back-squat', 3, 6),
  lift('romanian-deadlift', 3, 6),
  lift('calf-raise', 3, 12, 60),
]
const LEG_PRESS = {
  id: 'C7973E0E',
  title: 'Leg Press (Machine)',
  type: 'weight_reps',
  primaryMuscleGroup: 'quadriceps',
  equipment: 'machine',
}

const facts = (limit: number | null = 200): ChangeFacts => ({
  planned: PLANNED,
  minutes: 45,
  plannedLoad: 30,
  load: 30,
  week: { limit, trainingLoad: 180 },
  context: {
    listed: (id) =>
      id === LEG_PRESS.id
        ? { ...LEG_PRESS, hevyTemplateId: LEG_PRESS.id }
        : undefined,
    gymAccess: true,
  },
})

const AS_PLANNED = PLANNED.map((each) => unchanged(keyOf(each)))

// One Week with one strength Workout planned with these exercises.
const version = (planned: readonly PlannedExercise[]) => ({
  phases: [
    {
      kind: 'base',
      startsOn: '2027-01-04',
      endsOn: '2027-01-10',
      weeks: [
        week('2027-01-04', [
          workout('2027-01-06', 'strength', 45, {
            id: 'strength',
            trainingLoad: 30,
            exerciseList: 0,
          }),
        ]),
      ],
    },
  ],
  exerciseLists: [planned],
})

describe('the exercise sheet', () => {
  it('shows the load move as the sets change, and what can be saved', () => {
    const sheet = exerciseSheet(facts(), AS_PLANNED, 0, { sets: 4, each: 6 })

    expect(sheet).toMatchObject({
      load: 'Session load 30 → 33',
      changedFrom: 'Changed from 3 × 6.',
      save: { label: 'Save 4 × 6' },
    })
  })

  it('refuses what breaks the Week’s load rule, with what fits', () => {
    const sheet = exerciseSheet(facts(185), AS_PLANNED, 0, {
      sets: 4,
      each: 8,
    })

    expect(sheet?.save).toBeUndefined()
    expect(sheet?.overWeek).toBe(
      '4 × 8 puts this Week’s load above what its plan allows. Up to 4 × 6 fits.'
    )
  })

  it('stops at the top of the range and says so', () => {
    const sheet = exerciseSheet(facts(), AS_PLANNED, 0, { sets: 4, each: 8 })

    expect(sheet).toMatchObject({
      canMoreSets: false,
      canMoreEach: false,
      limit: 'The most for the back squat: 4 sets of 8',
    })
  })
})

describe('a changed Workout', () => {
  const edits = [
    ...swapped(AS_PLANNED, 0, LEG_PRESS.id).slice(0, 1),
    AS_PLANNED[2]!,
    { ...AS_PLANNED[1]!, sets: 4 },
  ]

  it('says what changed on each exercise', () => {
    expect(changeNotes(PLANNED, edits)).toEqual([
      'Swapped from back squat',
      'Moved',
      '3 × 6 before, moved',
    ])
  })

  it('puts everything back on one exercise with its undo', () => {
    expect(undoAt(PLANNED, edits, 2)).toEqual([
      edits[0],
      unchanged('romanian-deadlift'),
      edits[1],
    ])
  })

  it('shows on the plan only while the plan still holds what it was made from', () => {
    const outcome = changeExercises(facts(), edits)
    if (outcome.kind !== 'changed') throw new Error(outcome.kind)
    const change = {
      workoutId: 'strength',
      base: baseOfExercises(PLANNED),
      edits,
      changed: outcome.changed,
      trainingLoad: outcome.trainingLoad,
    }
    const shown = (planned: readonly PlannedExercise[]) => {
      const changed = withExerciseChanges(version(planned), [change])
      const at = changed.phases[0]?.weeks[0]?.workouts[0]?.exerciseList ?? 0
      return changed.exerciseLists[at]?.map(
        ({ name, exercise }) => name ?? exercise
      )
    }

    expect(shown(PLANNED)).toEqual([
      'Leg Press (Machine)',
      'calf-raise',
      'romanian-deadlift',
    ])
    expect(shown([lift('back-squat', 4, 5), ...PLANNED.slice(1)])).toEqual([
      'back-squat',
      'romanian-deadlift',
      'calf-raise',
    ])
  })
})
