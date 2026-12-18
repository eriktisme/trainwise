import { describe, expect, it } from 'vitest'

import type { PlanInput } from '@/domain/engine'
import { input } from '@/domain/engine/examples'

import { inputChanges } from './input-changes'

const marathon = {
  id: 'spring',
  name: 'Spring Marathon',
  date: '2027-04-11',
  sport: 'running',
  distanceMeters: 42_195,
  priority: 'A',
  minimumTarget: { kind: 'finish' },
  stretchTarget: null,
} as const

const pain = (id: string, reportedOn: string) => ({
  id,
  reportedOn,
  area: 'knee',
  severity: 'mild',
  changesMovement: false,
})

describe('what the Athlete changed between two inputs', () => {
  it('names each race and time off by its days, and the rest in a line each', () => {
    const before: PlanInput = {
      ...input(),
      goalEvents: [],
      interruptions: [
        {
          id: 'trip',
          type: 'travel',
          startsOn: '2027-02-01',
          endsOn: '2027-02-03',
          restriction: null,
        },
      ],
    }
    const after: PlanInput = {
      ...before,
      goalEvents: [marathon],
      interruptions: [],
      availability: { ...before.availability, hoursPerWeek: 9 },
    }

    expect(inputChanges(before, after)).toEqual([
      { kind: 'goal-event-added', name: 'Spring Marathon', date: '2027-04-11' },
      { kind: 'time-off-removed', date: '2027-02-01', endsOn: '2027-02-03' },
      { kind: 'availability' },
    ])
  })

  it('counts a new Pain Report, never an old one the weeks passing leave out, nor a course', () => {
    const before = {
      ...input(),
      goalEvents: [marathon],
      painReports: [pain('old', '2026-11-20')],
    } as PlanInput
    const later = { ...before, painReports: [] }
    const hilly = {
      ...later,
      goalEvents: [{ ...marathon, climbingMeters: 400 }],
    } as PlanInput
    const hurt = {
      ...later,
      painReports: [pain('new', '2027-01-02')],
    } as PlanInput

    expect(inputChanges(before, later)).toEqual([])
    expect(inputChanges(later, hilly)).toEqual([])
    expect(inputChanges(later, hurt)).toEqual([{ kind: 'pain' }])
  })
})
