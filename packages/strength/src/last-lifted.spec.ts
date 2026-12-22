import { describe, expect, it } from 'vitest'

import { addWeightOf, lastLiftedOf, type LiftedSession } from './last-lifted'

const SQUAT = { exercise: 'back-squat', weighted: true }
const SQUAT_IN_HEVY = 'D04AC939'

const session = (
  on: string,
  ...sets: (readonly [kind: string, kilograms: number | null, reps: number])[]
): LiftedSession => ({
  on,
  exercises: [
    {
      hevyTemplateId: SQUAT_IN_HEVY,
      sets: sets.map(([kind, kilograms, reps]) => ({ kind, kilograms, reps })),
    },
  ],
})

const WORKOUT = '2026-12-22'

describe('what the Athlete lifted last time', () => {
  it('shows the working sets of the last session before the Workout, a weight said once, without warm-ups or drop sets', () => {
    expect(
      lastLiftedOf(
        SQUAT,
        [
          session(WORKOUT, ['working', 100, 6]),
          session('2026-12-08', ['working', 75, 6]),
          session(
            '2026-12-15',
            ['warm-up', 40, 10],
            ['working', 80, 6],
            ['working', 80, 6],
            ['failure', 82.5, 5],
            ['drop', 60, 12]
          ),
        ],
        WORKOUT
      )
    ).toBe('Last time, 15 Dec: 80 kg × 6 · 6 · 82.5 kg × 5')
  })

  it('shows a weight lifted in pounds in kilograms, to one place', () => {
    expect(
      lastLiftedOf(
        SQUAT,
        [session('2026-12-15', ['working', 79.3787, 6])],
        WORKOUT
      )
    ).toBe('Last time, 15 Dec: 79.4 kg × 6')
  })

  it('shows nothing for a lift too old to start from, one with only a warm-up, or another exercise', () => {
    const lifted = session('2026-12-15', ['working', 80, 6])
    const nothing = [
      lastLiftedOf(SQUAT, [], WORKOUT),
      lastLiftedOf(SQUAT, [session('2026-10-26', ['working', 80, 6])], WORKOUT),
      lastLiftedOf(SQUAT, [session('2026-12-15', ['warm-up', 80, 6])], WORKOUT),
      // Another exercise of the same name has another ID in Hevy.
      lastLiftedOf(
        { exercise: 'hevy:mine', weighted: true },
        [lifted],
        WORKOUT
      ),
      lastLiftedOf({ ...SQUAT, weighted: false }, [lifted], WORKOUT),
    ]
    expect(nothing).toEqual(nothing.map(() => null))
    expect(
      lastLiftedOf(SQUAT, [session('2026-10-27', ['working', 80, 6])], WORKOUT)
    ).toBe('Last time, 27 Oct: 80 kg × 6')
  })

  it('never asks for more weight in the shorter session', () => {
    expect(addWeightOf(45)).toContain('add the smallest weight step')
    expect(addWeightOf(30)).toBeNull()
  })
})
