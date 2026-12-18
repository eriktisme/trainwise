import { describe, expect, it } from 'vitest'

import { type HevyExerciseTemplate, searchExerciseList } from './exercise-list'

const template = (
  title: string,
  primaryMuscleGroup: string,
  equipment: string,
  secondaryMuscleGroups: string[] = []
): HevyExerciseTemplate => ({
  id: title,
  title,
  type: 'weight_reps',
  primaryMuscleGroup,
  secondaryMuscleGroups,
  equipment,
  isCustom: false,
})

const LIST = [
  template('Bulgarian Split Squat', 'quadriceps', 'dumbbell', ['glutes']),
  template('Split Squat (Dumbbell)', 'quadriceps', 'dumbbell', ['glutes']),
  template('Squat (Barbell)', 'quadriceps', 'barbell', ['glutes']),
  template('Push Up', 'chest', 'none'),
  template('Narrow Grip Bench Press', 'triceps', 'barbell'),
  template('Hip Thrust (Barbell)', 'glutes', 'barbell'),
]

const titles = (query: string, narrowed = {}) =>
  searchExerciseList(LIST, { query, ...narrowed }, 10).map(({ title }) => title)

describe('searching the Exercise List', () => {
  it('finds a name in any word order and spelt roughly, best fit first', () => {
    expect(titles('split squat bulgarain')).toEqual(['Bulgarian Split Squat'])
    expect(titles('squats split')).toEqual([
      'Bulgarian Split Squat',
      'Split Squat (Dumbbell)',
    ])
    expect(titles('pushup')).toEqual(['Push Up'])
    // Written together only over whole words, never inside one, as `row` inside Narrow.
    expect(titles('row')).toEqual([])
  })

  it('narrows by muscle group, primary or secondary, and by equipment', () => {
    expect(titles('', { muscleGroup: 'glutes', equipment: 'barbell' })).toEqual(
      ['Hip Thrust (Barbell)', 'Squat (Barbell)']
    )
  })
})
