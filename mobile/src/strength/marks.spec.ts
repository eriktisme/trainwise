import type { ListedExercise } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { allAvoided, markRefusal, type MarkState } from './marks'

const listed = (
  id: string,
  primaryMuscleGroup = 'quadriceps',
  type = 'weight_reps'
): ListedExercise => ({
  id,
  title: `Exercise ${id}`,
  type,
  primaryMuscleGroup,
  secondaryMuscleGroups: [],
  equipment: 'barbell',
  isCustom: false,
})

const LIST = [
  listed('squat'),
  listed('lunge'),
  listed('curl', 'biceps'),
  listed('row', 'cardio', 'distance_duration'),
]

const stateOf = (
  marks: [string, 'like' | 'avoid'][],
  focus: MarkState['focus'] = 'lower body'
): MarkState => ({
  marks: marks.map(([hevyTemplateId, mark]) => ({
    hevyTemplateId,
    mark,
    title: hevyTemplateId,
    primaryMuscleGroup: 'quadriceps',
    equipment: 'barbell',
    markedAt: new Date(0),
  })),
  list: { readAt: '2026-12-19T09:00:00Z', exercises: LIST },
  focus,
  refused: [],
})

describe('liking and avoiding exercises on the phone', () => {
  it('keeps only the marks TrainWise keeps: strength ones from the list, and no more likes than a session has places', () => {
    const five = stateOf(
      ['a', 'b', 'c', 'd', 'e'].map((id) => [id, 'like'] as [string, 'like'])
    )

    expect(
      markRefusal(stateOf([]), { hevyTemplateId: 'squat', mark: 'like' })
    ).toBeUndefined()
    expect(
      markRefusal(stateOf([]), { hevyTemplateId: 'gone', mark: 'avoid' })
    ).toBeDefined()
    expect(
      markRefusal(stateOf([]), { hevyTemplateId: 'row', mark: 'like' })
    ).toBeDefined()
    expect(
      markRefusal(five, { hevyTemplateId: 'squat', mark: 'like' })
    ).toContain('5 at most')
    expect(
      markRefusal(
        stateOf(
          five.marks.map((m) => [m.hevyTemplateId, 'like']),
          'full body'
        ),
        {
          hevyTemplateId: 'squat',
          mark: 'like',
        }
      )
    ).toBeUndefined()
    expect(
      markRefusal(five, { hevyTemplateId: 'squat', mark: 'avoid' })
    ).toBeUndefined()
  })

  it('warns of each muscle group whose every strength exercise is avoided', () => {
    expect(allAvoided(stateOf([['squat', 'avoid']]))).toEqual([])
    expect(
      allAvoided(
        stateOf([
          ['squat', 'avoid'],
          ['lunge', 'avoid'],
        ])
      )
    ).toEqual(['quadriceps'])
  })
})
