import { describe, expect, it } from 'vitest'

import {
  moved,
  type Reason,
  type SeasonPlan,
  type Step,
  type Targets,
} from '@/domain/engine'

import { daysDecidedBy, plannedDaysOf, workoutIdOf } from './workouts'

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

const ATHLETE = '0196a7a4-0000-7000-8000-000000000001'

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
    const [tuesday] = plannedDaysOf(ATHLETE, plan, '2027-01-05', '2027-01-05')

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

  describe('say which day one moved came from, so an Activity there still finds it', () => {
    const tuesdayAfter = (...moves: Reason[]) => {
      const again: SeasonPlan = {
        ...plan,
        phases: plan.phases.map((phase) => ({
          ...phase,
          weeks: phase.weeks.map((week) => ({
            ...week,
            workouts: week.workouts.map((w) =>
              w.date === '2027-01-05'
                ? moves.reduce((each, by) => moved(each, w.date, by), w)
                : w
            ),
          })),
        })),
      }
      return plannedDaysOf(ATHLETE, again, '2027-01-05', '2027-01-05')[0]
        ?.workouts[0]
    }

    it('the newest move only, after one moved by hand is swapped off its day for Readiness', () => {
      expect(
        tuesdayAfter(
          { code: 'moved', params: { from: '2027-01-03' } },
          {
            code: 'swapped-for-readiness',
            params: { from: '2027-01-04', with: '2027-01-04/0' },
          }
        )
      ).toMatchObject({
        movedFrom: '2027-01-04',
        swappedWith: workoutIdOf(ATHLETE, '2027-01-04/0'),
      })
    })

    it('never for the easy one brought onto today in a swap, which names no partner', () => {
      expect(
        tuesdayAfter({
          code: 'swapped-for-readiness',
          params: { from: '2027-01-07' },
        })
      ).toMatchObject({ movedFrom: null, swappedWith: null })
    })
  })

  it('cover every day of the plan asked for, a rest day with no Workouts', () => {
    const days = plannedDaysOf(ATHLETE, plan, '2027-01-01', '2027-01-31')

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

  it('keep their ID in a new Version that plans the same day and place, the one Intervals.icu is sent', () => {
    const ids = (from: SeasonPlan) =>
      plannedDaysOf(ATHLETE, from, '2027-01-01', '2027-01-31').flatMap((day) =>
        day.workouts.map((each) => each.id)
      )
    // Thursday's run is now a long run: another Workout in the same place, which an answer naming it still names.
    const redrafted: SeasonPlan = JSON.parse(
      JSON.stringify(plan).replace('"easy-run"', '"long-run"')
    )

    expect(new Set(ids(plan)).size).toBe(3)
    expect(ids(redrafted)).toEqual(ids(plan))
    // Thursday's first run or ride, and its first strength session, counted apart.
    expect(ids(plan).slice(1)).toEqual([
      workoutIdOf(ATHLETE, '2027-01-07/0'),
      workoutIdOf(ATHLETE, '2027-01-07/strength-0'),
    ])
  })
})

describe('which approved Version plans a day', () => {
  it('is the one approved last from its first day on, with nothing after its last', () => {
    const decided = daysDecidedBy(
      [
        { id: 'shorter', startsOn: '2027-02-01', endsOn: '2027-03-31' },
        { id: 'first', startsOn: '2027-01-04', endsOn: '2027-04-25' },
      ],
      '2027-01-01',
      '2027-12-31'
    )

    expect(decided).toEqual([
      { id: 'shorter', from: '2027-02-01', until: '2027-03-31' },
      { id: 'first', from: '2027-01-04', until: '2027-01-31' },
    ])
  })
})
