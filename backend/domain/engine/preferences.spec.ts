import { STRENGTH_SESSIONS } from '@repo/strength'
import { describe, expect, it } from 'vitest'

import { exercisesFor } from './exercises'
import { withPreferences } from './preferences'

const { minutes, exercises } = STRENGTH_SESSIONS['bodyweight-strength']
const PLANNED = exercisesFor(exercises, [])

const hevy = (
  hevyTemplateId: string,
  title: string,
  primaryMuscleGroup: string,
  type = 'reps_only'
) => ({ hevyTemplateId, title, type, primaryMuscleGroup, equipment: 'none' })

const PUSH_UP = hevy('392887AA', 'Push Up', 'chest')
const PIKE_PUSH_UP = hevy('0EFE8162', 'Pike Pushup', 'shoulders')
const DIAMOND_PUSH_UP = hevy('custom-diamond', 'Diamond Push Up', 'triceps')

const planned = (liked: object[], avoided: object[], gymAccess = false) =>
  withPreferences(PLANNED, minutes, {
    preferences: { liked, avoided } as never,
    gymAccess,
    history: [],
  })

describe('likes and avoids', () => {
  it('never plans an avoided exercise, putting the closest one not avoided in its place, or none', () => {
    const once = planned([], [PUSH_UP])
    const twice = planned([], [PUSH_UP, PIKE_PUSH_UP])

    expect(once.exercises.map(({ exercise }) => exercise)).not.toContain(
      'push-up'
    )
    expect(once.reasons).toContainEqual({
      code: 'exercise-avoided',
      params: { exercise: 'push-up', instead: 'pike-push-up' },
    })
    expect(twice.exercises.map(({ exercise }) => exercise)).not.toContain(
      'pike-push-up'
    )
  })

  it('puts a liked exercise in place of its closest catalogue Exercise, sized from it', () => {
    const { exercises: liked, reasons } = planned([DIAMOND_PUSH_UP], [])

    expect(liked).toContainEqual(
      expect.objectContaining({
        name: 'Diamond Push Up',
        hevyTemplateId: 'custom-diamond',
        sizedFrom: 'push-up',
      })
    )
    expect(liked.map(({ exercise }) => exercise)).not.toContain('push-up')
    expect(reasons).toContainEqual({
      code: 'exercise-liked',
      params: { title: 'Diamond Push Up', from: 'push-up' },
    })
  })
})
