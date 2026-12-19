import { describe, expect, it } from 'vitest'

import { workout } from './fixtures'
import { endOfNextWeek } from './days'
import { canChange } from './workout-options'

const TEMPO = '0193a000-0000-7000-8000-000000000001'
// Thursday's tempo run.
const tempo = workout('2026-12-10', 'running', 45, {
  id: TEMPO,
  kind: 'hard',
  template: 'tempo-run',
  trainingLoad: 60,
})

describe('a Workout’s options', () => {
  it('can change only one with options, not done, from today on, and none of today once one of today is done', () => {
    const MORNING = '0193a000-0000-7000-8000-000000000003'
    const morning = workout('2026-12-10', 'strength', 30, { id: MORNING })
    const on = (today: string, done: string[] = [], options = [TEMPO]) =>
      canChange(tempo, {
        withOptions: new Set(options),
        today,
        done: new Set(done),
        week: [tempo, morning],
      })

    expect(on('2026-12-10')).toBe(true)
    expect(on('2026-12-10', [TEMPO])).toBe(false)
    expect(on('2026-12-10', [MORNING])).toBe(false)
    expect(on('2026-12-11')).toBe(false)
    expect(on('2026-12-09', [], [])).toBe(false)
  })

  it('reach to the Sunday of next week', () => {
    expect(endOfNextWeek('2026-12-07')).toBe('2026-12-20')
    expect(endOfNextWeek('2026-12-14')).toBe('2026-12-27')
  })
})
