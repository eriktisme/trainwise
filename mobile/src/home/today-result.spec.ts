import { describe, expect, it } from 'vitest'

import { formatDuration } from '@/format/format'

import { workoutResult } from './today-result'

const WORKOUT_ID = '00000000-0000-4000-8000-000000000001'

const ride = {
  sport: 'cycling' as const,
  durationSeconds: 5520,
  trainingLoad: 68,
  effort: null,
}

const matched = (completion: 'completed' | 'partly-completed') => ({
  status: 'matched' as const,
  workoutId: WORKOUT_ID,
  workoutDate: '2026-12-17',
  comparison: {
    completion,
    time: { planned: 5400, done: 5520, verdict: 'on-target' as const },
    trainingLoad: { planned: 65, done: 68, verdict: 'on-target' as const },
    steps: null,
  },
})

describe("Home's result row for a done Workout", () => {
  it('puts what was done against what was planned, and how hard it felt once said', () => {
    const result = workoutResult({
      ...ride,
      effort: 4,
      match: matched('completed'),
    })

    expect(result).toMatchObject({
      status: 'Done as planned',
      tone: 'positive',
      pending: false,
    })
    expect(result.facts).toBe(
      `${formatDuration(5520)} of ${formatDuration(5400)} · load 68 of 65 · felt 4, steady`
    )
  })

  it('marks a Workout done only in part with caution, not as a success', () => {
    expect(
      workoutResult({ ...ride, match: matched('partly-completed') })
    ).toMatchObject({ status: 'Partly done', tone: 'caution' })
  })

  it('says only what was measured while the comparison waits for the next Update', () => {
    const result = workoutResult({
      ...ride,
      match: { status: 'replaced', workoutId: WORKOUT_ID, comparison: null },
    })

    expect(result).toMatchObject({ status: 'Done', pending: true })
    expect(result.facts).toBe(`${formatDuration(5520)} · load 68`)
  })
})
