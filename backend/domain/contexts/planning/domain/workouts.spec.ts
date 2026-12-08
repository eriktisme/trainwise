import { describe, expect, it } from 'vitest'

import type { SeasonPlan, Step, Targets } from '@/domain/engine'

import { plannedDaysOf } from './workouts'

const NO_TARGETS: Targets = {
  power: null,
  pace: null,
  heartRate: null,
  zone: null,
}

const step = (kind: Step['kind'], minutes: number): Step => ({
  kind,
  minutes,
  intensity: kind === 'work' ? 'threshold' : 'endurance',
  targets: NO_TARGETS,
})

const VERSION = '0196a7a4-0000-7000-8000-000000000001'

// One Week: a threshold run on Tuesday, an easy run and a gym session on Thursday.
const plan: SeasonPlan = {
  engineVersion: 'test',
  startsOn: '2027-01-04',
  tradeOffs: [],
  phases: [
    {
      kind: 'base',
      startsOn: '2027-01-04',
      endsOn: '2027-01-10',
      reasons: [],
      weeks: [
        {
          startsOn: '2027-01-04',
          kind: 'loading',
          ceiling: 400,
          target: 300,
          trainingLoad: 150,
          minutes: 160,
          reasons: [],
          workouts: [
            {
              kind: 'hard',
              date: '2027-01-05',
              sport: 'running',
              template: 'threshold-run',
              minutes: 47,
              trainingLoad: 60,
              warmUp: step('warm-up', 15),
              main: {
                repeats: 3,
                work: step('work', 6),
                recovery: step('recovery', 2),
              },
              coolDown: step('cool-down', 10),
              reasons: [],
            },
            {
              kind: 'easy',
              date: '2027-01-07',
              sport: 'running',
              template: 'easy-run',
              minutes: 45,
              trainingLoad: 40,
              warmUp: null,
              main: step('steady', 45),
              coolDown: null,
              reasons: [],
            },
            {
              kind: 'strength',
              date: '2027-01-07',
              sport: 'strength',
              template: 'strength-maintenance',
              minutes: 30,
              trainingLoad: 20,
              exercises: [],
              reasons: [],
            },
          ],
        },
      ],
    },
  ],
}

describe("a Season Plan's Workouts, as matching reads them", () => {
  it('are each repeat a step of its own, with a recovery only between repeats', () => {
    const [tuesday] = plannedDaysOf(VERSION, plan, '2027-01-05', '2027-01-05')

    expect(tuesday?.workouts[0]?.steps.map((each) => each.kind)).toEqual([
      'warm-up',
      'work',
      'recovery',
      'work',
      'recovery',
      'work',
      'cool-down',
    ])
  })

  it('cover every day of the plan asked for, a rest day with no Workouts', () => {
    const days = plannedDaysOf(VERSION, plan, '2027-01-01', '2027-01-31')

    expect(days.map((day) => day.date)).toEqual([
      '2027-01-04',
      '2027-01-05',
      '2027-01-06',
      '2027-01-07',
      '2027-01-08',
      '2027-01-09',
      '2027-01-10',
    ])
    expect(days[0]?.workouts).toEqual([])
  })

  it('each have an ID of their own, the same every time the Version is read', () => {
    const ids = (version: string) =>
      plannedDaysOf(version, plan, '2027-01-01', '2027-01-31').flatMap((day) =>
        day.workouts.map((each) => each.id)
      )

    expect(new Set(ids(VERSION)).size).toBe(3)
    expect(ids(VERSION)).toEqual(ids(VERSION))
    expect(ids(VERSION)).not.toEqual(
      ids('0196a7a4-0000-7000-8000-000000000002')
    )
  })
})
