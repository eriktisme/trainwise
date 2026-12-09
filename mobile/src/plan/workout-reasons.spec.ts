import type { PlannedReason } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import {
  reasonsOfWorkout,
  type WorkoutReasonFacts,
  workoutReasonLines,
} from './workout-reasons'

const MARATHON = '0193a5d0-0000-7000-8000-000000000003'

const facts: WorkoutReasonFacts = {
  goalEvents: [{ id: MARATHON, name: 'Autumn marathon', date: '2027-10-10' }],
  timeOff: [],
  today: '2027-03-01',
}

const purpose = (goalEvent: string): PlannedReason => ({
  code: 'purpose',
  params: { phase: 'build', weekKind: 'loading', week: 3, weeks: 8, goalEvent },
})

describe('why a Workout is in the plan, in words', () => {
  it('answers each question from the reasons its Version holds, and skips one it has no words for', () => {
    const version: PlannedReason[] = [
      {
        code: 'intensity',
        params: { intensity: 'threshold', zone: 4, by: 'pace' },
      },
      { code: 'a-newer-engine-reason', params: {} },
      { code: 'preferred-day', params: { weekday: 'tuesday' } },
      purpose(MARATHON),
    ]

    const lines = workoutReasonLines(
      reasonsOfWorkout({ reasons: [3, 2, 1, 0, 9] }, version),
      facts
    )

    expect(lines.trains).toHaveLength(1)
    expect(lines.day).toHaveLength(1)
    expect(lines.effort).toHaveLength(1)
    expect(lines.trains[0]).toContain('Autumn marathon')
  })

  it('tells the days before a Goal Event from the days after it', () => {
    const around = (days: number): PlannedReason => ({
      code: 'around-goal-event',
      params: { goalEvent: MARATHON, days },
    })

    const { day } = workoutReasonLines([around(-2), around(2)], facts)

    expect(day[0]).toMatch(/before/)
    expect(day[1]).toMatch(/after/)
  })

  it('still reads once the Goal Event it names was removed, without its ID', () => {
    const gone = '0193a5d0-0000-7000-8000-0000000000ff'

    const { trains } = workoutReasonLines([purpose(gone)], facts)

    expect(trains).toHaveLength(1)
    expect(trains[0]).not.toContain(gone)
  })
})
