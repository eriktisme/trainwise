import { describe, expect, it } from 'vitest'

import { checkChange } from './check'
import { input, interruption, weeksOf } from './examples'
import type { SeasonPlan, Week, Workout } from './plan'
import { planSeason } from './plan-season'

const plan = planSeason(input())

// Moves one Workout to another day of its Week, and keeps the Week's totals as they were.
const moved = (from: Workout, to: string): SeasonPlan => ({
  ...plan,
  phases: plan.phases.map((phase) => ({
    ...phase,
    weeks: phase.weeks.map((week) => ({
      ...week,
      workouts: week.workouts.map((w) => (w === from ? { ...w, date: to } : w)),
    })),
  })),
})

const firstOf = (kind: Workout['kind']): Workout => {
  const found = weeksOf(plan)
    .flatMap((week) => week.workouts)
    .find((w) => w.kind === kind)
  if (found === undefined) throw new Error(`The plan has no ${kind} Workout.`)
  return found
}

const dayAfter = (date: string) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10)

describe('checking a change to a Season Plan', () => {
  it('refuses a hard session moved to the day after a long one', () => {
    const long = firstOf('long')

    const found = checkChange(
      input(),
      plan,
      moved(firstOf('hard'), dayAfter(long.date))
    )

    expect(found).toContainEqual({
      code: 'hard-days-together',
      date: dayAfter(long.date),
    })
  })

  it('refuses a Workout added in time off, and a long one in an injury that allows easy riding', () => {
    const hard = firstOf('hard')
    const long = firstOf('long')
    const away = input({
      interruptions: [
        interruption({ startsOn: hard.date, endsOn: hard.date }),
        interruption({
          id: 'knee',
          type: 'injury',
          startsOn: long.date,
          endsOn: long.date,
          restriction: 'no-running',
        }),
      ],
    })

    expect(checkChange(away, { ...plan, phases: [] }, plan)).toEqual(
      expect.arrayContaining([
        { code: 'interruption', date: hard.date },
        { code: 'restriction', date: long.date },
      ])
    ) // A day that already breaks the Restriction may not take a second Workout that breaks it.
    expect(checkChange(away, plan, moved(hard, long.date))).toContainEqual({
      code: 'restriction',
      date: long.date,
    })
  })

  it('refuses a Workout on a rest day, a second on a day that is not a double day, and weights without a gym', () => {
    const gym = input({
      availability: { ...input().availability, gymAccess: true },
    })
    const strength = weeksOf(planSeason(gym))
      .flatMap((week) => week.workouts)
      .find((w) => w.kind === 'strength')
    if (strength === undefined) throw new Error('No strength Workout.')
    const easy = firstOf('easy')
    const hard = firstOf('hard')
    // The first Week's Monday, a rest day, and its Tuesday, which has a hard session already.
    const added = [
      { ...easy, date: '2027-01-04' },
      { ...strength, date: hard.date },
    ]
    const withAdded: SeasonPlan = {
      ...plan,
      phases: plan.phases.map((phase, i) =>
        i === 0
          ? {
              ...phase,
              weeks: phase.weeks.map((week, j) =>
                j === 0
                  ? { ...week, workouts: [...week.workouts, ...added] }
                  : week
              ),
            }
          : phase
      ),
    }

    expect(checkChange(input(), plan, withAdded)).toEqual(
      expect.arrayContaining([
        { code: 'rest-day', date: '2027-01-04' },
        { code: 'too-many-on-day', date: hard.date },
        { code: 'no-gym', date: hard.date },
      ])
    )
    expect(checkChange(gym, plan, withAdded)).not.toContainEqual({
      code: 'no-gym',
      date: hard.date,
    })
  })

  it('lets bodyweight strength through without a gym', () => {
    const chosen = input({ sports: ['running', 'cycling', 'strength'] })
    const withStrength = planSeason(chosen)
    const withoutStrength: SeasonPlan = {
      ...withStrength,
      phases: withStrength.phases.map((phase) => ({
        ...phase,
        weeks: phase.weeks.map((week) => ({
          ...week,
          workouts: week.workouts.filter((w) => w.kind !== 'strength'),
        })),
      })),
    }

    expect(
      weeksOf(withStrength).some((week) =>
        week.workouts.some((w) => w.kind === 'strength')
      )
    ).toBe(true)
    expect(
      checkChange(chosen, withoutStrength, withStrength).map((v) => v.code)
    ).not.toContain('no-gym')
  })

  it('refuses a Week made heavier than its load limit, or heavier still when it was already over', () => {
    // Its first Workout takes the rest of the load, since the limit counts the Workouts.
    const heavier = (week: Week, load: number): Week => {
      const rest = week.workouts
        .slice(1)
        .reduce(
          (sum, w) => (w.kind === 'goal-event' ? sum : sum + w.trainingLoad),
          0
        )
      return {
        ...week,
        trainingLoad: load,
        workouts: week.workouts.map((w, i) =>
          i === 0 && w.kind !== 'goal-event'
            ? { ...w, trainingLoad: load - rest }
            : w
        ),
      }
    }
    const [first] = weeksOf(plan)
    if (first === undefined) throw new Error('The plan has no Weeks.')
    const loaded = (over: number): SeasonPlan => ({
      ...plan,
      phases: plan.phases.map((phase, i) =>
        i === 0
          ? {
              ...phase,
              weeks: phase.weeks.map((week, j) =>
                j === 0 ? heavier(week, week.ceiling + over) : week
              ),
            }
          : phase
      ),
    })
    const overLimit = { code: 'load-limit', date: first.startsOn }

    expect(checkChange(input(), plan, loaded(1))).toContainEqual(overLimit)
    expect(checkChange(input(), loaded(1), loaded(2))).toContainEqual(overLimit)
    expect(checkChange(input(), loaded(2), loaded(1))).toEqual([])
  })
})
