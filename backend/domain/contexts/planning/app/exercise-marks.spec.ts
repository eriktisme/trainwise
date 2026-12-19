import { describe, expect, it } from 'vitest'

import type { ExerciseMark } from '../domain/exercise-marks'
import { markExercise } from './exercise-marks'

const AT = new Date('2026-12-19T09:00:00Z')

const listed = (id: string, type = 'weight_reps') => ({
  hevyTemplateId: id,
  title: `Exercise ${id}`,
  type,
  primaryMuscleGroup: 'quadriceps',
  equipment: 'barbell',
})

const portsWith = ({ connected = true, held = [] as ExerciseMark[] } = {}) => {
  let marks = [...held]
  return {
    marks: () => marks,
    ports: {
      marks: {
        list: async () => marks,
        save: async (mark: ExerciseMark) => {
          marks = [
            ...marks.filter((m) => m.hevyTemplateId !== mark.hevyTemplateId),
            mark,
          ]
        },
        remove: async (id: string) => {
          marks = marks.filter((m) => m.hevyTemplateId !== id)
        },
      },
      listed: async (id: string) =>
        id === 'gone'
          ? undefined
          : listed(id, id === 'row' ? 'distance_duration' : 'weight_reps'),
      hevyConnected: async () => connected,
      strengthFocus: async () => 'lower body' as const,
    },
  }
}

const liked = (id: string): ExerciseMark => ({
  ...listed(id),
  mark: 'like',
  markedAt: AT,
  inUse: true,
})

describe('marking an exercise', () => {
  it('keeps no mark without Hevy, for one gone from the list or one no strength session holds', async () => {
    for (const [held, id, reason] of [
      [portsWith({ connected: false }), 'squat', 'hevy not connected'],
      [portsWith(), 'gone', 'exercise not in list'],
      [portsWith(), 'row', 'not a strength exercise'],
    ] as const) {
      const answer = await markExercise(
        held.ports,
        { hevyTemplateId: id, mark: 'avoid' },
        AT
      )

      expect(answer).toMatchObject({ status: 'refused', reason })
      expect(held.marks()).toEqual([])
    }
  })

  it('likes no more exercises than a session has places, but lets one liked become avoided', async () => {
    const full = portsWith({
      held: ['a', 'b', 'c', 'd', 'e'].map(liked),
    })

    const sixth = await markExercise(
      full.ports,
      { hevyTemplateId: 'f', mark: 'like' },
      AT
    )
    const swapped = await markExercise(
      full.ports,
      { hevyTemplateId: 'a', mark: 'avoid' },
      AT
    )
    const again = await markExercise(
      full.ports,
      { hevyTemplateId: 'f', mark: 'like' },
      AT
    )

    expect(sixth).toMatchObject({ status: 'refused', reason: 'too many likes' })
    expect(swapped).toEqual({ status: 'accepted' })
    expect(again).toEqual({ status: 'accepted' })
    expect(
      full
        .marks()
        .map(({ hevyTemplateId, mark }) => `${hevyTemplateId}:${mark}`)
    ).toEqual(['b:like', 'c:like', 'd:like', 'e:like', 'a:avoid', 'f:like'])
  })
})
