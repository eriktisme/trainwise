import type { ActivitySet } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { liftedOf } from './lifted'

const set = (
  kilograms: number | null,
  reps: number | null,
  more: Partial<ActivitySet> = {}
): ActivitySet => ({
  kind: 'working',
  reps,
  kilograms,
  seconds: null,
  meters: null,
  ...more,
})

const lines = (sets: ActivitySet[]) => {
  const [row] = liftedOf([{ name: 'Lift', hevyTemplateId: null, sets }]).rows
  return [row?.sets, row?.warmUp]
}

describe('what was lifted', () => {
  it('says a weight once for the sets in a row at it, and the warm-up apart', () => {
    expect(
      lines([
        set(40, 10, { kind: 'warm-up' }),
        set(80, 5),
        set(80, 5),
        set(80, 4),
      ])
    ).toEqual(['80\u00a0kg × 5 · 5 · 4', 'Warm-up 40\u00a0kg × 10'])
  })

  it('names each weight where it changes, a drop set included', () => {
    expect(
      lines([set(60, 8), set(60, 8), set(70, 6), set(50, 10, { kind: 'drop' })])
    ).toEqual(['60\u00a0kg × 8 · 8 · 70\u00a0kg × 6 · 50\u00a0kg × 10', null])
  })

  it('words held sets in time, and bodyweight sets as reps', () => {
    expect(
      lines([
        set(null, null, { seconds: 45 }),
        set(null, null, { seconds: 90 }),
      ])
    ).toEqual(['45\u00a0s · 1:30', null])
    expect(lines([set(null, 12), set(null, 10)])).toEqual([
      '12 · 10 reps',
      null,
    ])
  })

  it('counts the exercises and the working sets, leaving warm-ups out', () => {
    expect(
      liftedOf([
        {
          name: 'Squat',
          hevyTemplateId: null,
          sets: [set(40, 10, { kind: 'warm-up' }), set(80, 5)],
        },
      ]).summary
    ).toBe('1 exercise · 1 working set')
  })
})
