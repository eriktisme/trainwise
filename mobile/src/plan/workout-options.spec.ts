import type { WorkoutOption } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { week, workout } from './fixtures'
import { endOfNextWeek } from './days'
import { canChange, optionsView } from './workout-options'

const TEMPO = '0193a000-0000-7000-8000-000000000001'
const LONG = '0193a000-0000-7000-8000-000000000002'

// Thursday's tempo run, in a Week with Saturday's long ride and Sunday's easy run.
const tempo = workout('2026-12-10', 'running', 45, {
  id: TEMPO,
  kind: 'hard',
  template: 'tempo-run',
  trainingLoad: 60,
})
const thisWeek = week('2026-12-07', [
  tempo,
  workout('2026-12-12', 'cycling', 150, {
    id: LONG,
    kind: 'long',
    template: 'long-ride',
  }),
  workout('2026-12-13', 'running', 50, { template: 'easy-run' }),
])
const changed = { workout: { ...tempo, id: TEMPO }, week: thisWeek }

const option = (
  kind: string,
  date: string,
  more: Partial<WorkoutOption> = {}
): WorkoutOption => ({
  kind,
  date,
  swapWith: null,
  minutes: 45,
  trainingLoad: 60,
  weekTrainingLoad: thisWeek.trainingLoad,
  weekMinutes: thisWeek.minutes,
  breaks: [],
  ...more,
})

describe('a Workout’s options', () => {
  it('group those offered by kind, each with what it does to the Week, and say why each left out is', () => {
    const view = optionsView(
      [
        option('ease', '2026-12-10', {
          minutes: 40,
          weekTrainingLoad: thisWeek.trainingLoad - 28,
          weekMinutes: thisWeek.minutes - 5,
        }),
        option('move', '2026-12-12', {
          breaks: [
            { code: 'too-many-on-day', date: '2026-12-12' },
            { code: 'too-many-on-day', date: '2026-12-12' },
          ],
        }),
        option('swap', '2026-12-12', { swapWith: LONG }),
        option('teleport', '2026-12-11'),
        option('move', '2026-12-11'),
      ],
      changed
    )

    expect(view.groups.map(({ label }) => label)).toEqual([
      'Move it',
      'Swap it',
      'Make it easier',
    ])
    const [move, swap, ease] = view.groups.flatMap(({ rows }) => rows)
    expect(move?.title).toBe('Move to Friday 11 December')
    expect(move?.effect).toBe('stays at load 260\u00a0· 4\u00a0h\u00a005')
    expect(swap?.title).toBe('Swap with Saturday’s long ride')
    expect(swap?.choice).toEqual({
      workoutId: TEMPO,
      kind: 'swap',
      date: '2026-12-12',
      swapWith: LONG,
    })
    expect(ease?.effect).toBe(
      'load 260\u00a0→ 232\u00a0· 4\u00a0h\u00a005\u00a0→ 4\u00a0h\u00a000'
    )
    expect(view.leftOut).toEqual([
      {
        key: 'move 2026-12-12 ',
        title: 'Move to Saturday 12 December',
        why: 'Saturday already has your long ride, and a day takes one hard or long session at most.',
      },
    ])
  })

  it('can change only one with options, not done, from today on, and none of today once one of today is done', () => {
    const MORNING = '0193a000-0000-7000-8000-000000000003'
    const morning = workout('2026-12-10', 'strength', 30, { id: MORNING })
    const days = { withOptions: new Set([TEMPO]), week: [tempo, morning] }
    const on = (today: string, ...done: string[]) =>
      canChange(tempo, { ...days, today, done: new Set(done) })

    expect(on('2026-12-10')).toBe(true)
    expect(on('2026-12-10', TEMPO)).toBe(false)
    expect(on('2026-12-10', MORNING)).toBe(false)
    expect(on('2026-12-09', MORNING)).toBe(true)
    expect(on('2026-12-11')).toBe(false)
    expect(
      canChange(tempo, {
        ...days,
        withOptions: new Set(),
        today: '2026-12-09',
        done: new Set(),
      })
    ).toBe(false)
  })

  it('reach to the Sunday of next week', () => {
    expect(endOfNextWeek('2026-12-07')).toBe('2026-12-20')
    expect(endOfNextWeek('2026-12-13')).toBe('2026-12-20')
    expect(endOfNextWeek('2026-12-14')).toBe('2026-12-27')
  })
})
