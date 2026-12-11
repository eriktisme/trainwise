import { describe, expect, it } from 'vitest'

import { type PlanInput, planSeason, type SeasonPlan } from '@/domain/engine'

import { keepingDaysPlanned } from './season-plan'
import { keyedWorkoutsOf } from './workouts'

const TODAY = '2027-01-05'

const planOf = (hoursPerWeek: number, startsOn = '2027-01-04'): SeasonPlan =>
  planSeason({
    startsOn,
    goalEvents: [],
    availability: {
      hoursPerWeek,
      preferredDays: [
        { day: 'tuesday', times: ['evening'] },
        { day: 'saturday', times: ['morning'] },
      ],
      doubleDays: [],
      gymAccess: false,
    },
    interruptions: [],
    thresholds: [],
    recentActivities: [
      { on: '2026-12-29', sport: 'running', trainingLoad: 60 },
    ],
  } satisfies PlanInput)

// Six hours plan an easy run on Tuesday the 5th; one hour plans nothing that day.
const tuesday = keyedWorkoutsOf(planOf(6)).filter(
  ({ workout }) => workout.date === TODAY
)
const firstWeek = (plan: SeasonPlan) => plan.phases[0]?.weeks[0]
const [run] = tuesday.flatMap(({ key, workout }) =>
  workout.kind === 'easy' ? [{ key, workout }] : []
)

const keepingTuesday = (draft: SeasonPlan) =>
  keepingDaysPlanned(draft, {
    days: [{ date: TODAY, workouts: tuesday }],
    doneLater: [],
    today: TODAY,
  })

describe('keeping the days planned when a Draft is approved', () => {
  it('changes nothing in a Draft whose first day is after today', () => {
    const draft = planOf(1, '2027-01-06')

    const kept = keepingTuesday(draft)

    expect(kept).toBe(draft)
  })

  it("keeps today's Workouts and moves their Week's Training Load and minutes by them", () => {
    const draft = planOf(1)

    const kept = keepingTuesday(draft)

    expect(firstWeek(kept)).toMatchObject({
      trainingLoad:
        (firstWeek(draft)?.trainingLoad ?? 0) +
        (run?.workout.trainingLoad ?? NaN),
      minutes: (firstWeek(draft)?.minutes ?? 0) + (run?.workout.minutes ?? NaN),
    })
  })

  it('keeps a Workout moved off today and done, under its key, on the later day it was moved to', () => {
    const moved = {
      key: '2027-01-08/0',
      workout: { ...tuesday[0]!.workout, date: '2027-01-08' },
    }

    const kept = keepingDaysPlanned(planOf(1), {
      days: [],
      doneLater: [moved],
      today: TODAY,
    })

    expect(
      keyedWorkoutsOf(kept).find(({ key }) => key === moved.key)?.workout.date
    ).toBe('2027-01-08')
  })
})
