import { describe, expect, it } from 'vitest'

import { dayNumber, weekdayIndex } from './days'
import { goalEvent, input, trainingOf, weeksOf, workoutsOf } from './examples'
import { planSeason } from './plan-season'
import { hardDaysOf } from './week'

const weekdayOf = (date: string) => weekdayIndex(dayNumber(date))

const hardOrRaceDays = (plan: ReturnType<typeof planSeason>): number[] =>
  workoutsOf(plan)
    .filter((w) => w.kind === 'hard' || w.kind === 'goal-event')
    .map((w) => dayNumber(w.date))

describe('filling a Week', () => {
  it('keeps hard days at least a day apart, across Sports, Weeks and Goal Events', () => {
    const plan = planSeason(
      input({
        availability: {
          hoursPerWeek: 10,
          preferredDays: (
            [
              'monday',
              'tuesday',
              'wednesday',
              'thursday',
              'friday',
              'saturday',
              'sunday',
            ] as const
          ).map((day) => ({ day, times: ['morning' as const] })),
          doubleDays: [],
          gymAccess: false,
        },
        goalEvents: [
          goalEvent(),
          goalEvent({
            id: 'c-ride',
            date: '2027-03-21',
            sport: 'cycling',
            distanceMeters: 60_000,
            priority: 'C',
          }),
        ],
      })
    )
    const days = hardOrRaceDays(plan).toSorted((a, b) => a - b)

    expect(days.length).toBeGreaterThan(20)
    days
      .slice(1)
      .forEach((day, i) =>
        expect(day - (days[i] ?? 0)).toBeGreaterThanOrEqual(2)
      )
  })

  it('never puts a hard session on a Monday after a hard Sunday', () => {
    expect(hardDaysOf([0, 2, 4, 6], 2, [], true)).not.toContain(0)
    expect(hardDaysOf([0, 2, 4, 6], 2, [], false)).toContain(0)
  })

  it('plans only on the Athlete’s preferred days, one Workout a day, two on a double day, within their hours', () => {
    const availability = {
      ...input().availability,
      doubleDays: ['wednesday' as const],
      gymAccess: true,
    }
    const plan = planSeason(input({ availability }))
    const preferred = new Set([1, 2, 3, 5, 6])

    for (const week of weeksOf(plan)) {
      expect(week.minutes).toBeLessThanOrEqual(availability.hoursPerWeek * 60)
      const perDay = new Map<string, number>()
      for (const workout of week.workouts) {
        if (workout.kind === 'goal-event') continue
        expect(preferred.has(weekdayOf(workout.date))).toBe(true)
        perDay.set(workout.date, (perDay.get(workout.date) ?? 0) + 1)
      }
      for (const [date, count] of perDay)
        expect(count).toBeLessThanOrEqual(weekdayOf(date) === 2 ? 2 : 1)
    }
  })

  it('puts strength on a hard day with room for two, or else never on the day before a hard or long session', () => {
    const plan = planSeason(
      input({
        availability: {
          ...input().availability,
          gymAccess: true,
          doubleDays: ['tuesday'],
        },
      })
    )
    const workouts = trainingOf(plan)
    const strength = workouts.filter((w) => w.kind === 'strength')

    expect(strength.length).toBeGreaterThan(10)
    for (const session of strength) {
      const sameDay = workouts.filter(
        (w) => w.date === session.date && w.kind === 'hard'
      )
      const nextDay = workouts.filter(
        (w) =>
          dayNumber(w.date) === dayNumber(session.date) + 1 &&
          (w.kind === 'hard' || w.kind === 'long')
      )
      expect(sameDay.length > 0 || nextDay.length === 0).toBe(true)
    }
    expect(
      strength.some((s) =>
        workouts.some((w) => w.date === s.date && w.kind === 'hard')
      )
    ).toBe(true)
  })

  it('plans no strength without a gym', () => {
    const plan = planSeason(input())

    expect(trainingOf(plan).filter((w) => w.sport === 'strength')).toEqual([])
  })

  it('plans one hard session a Week in Build under four hours, and two from four hours', () => {
    const hardInBuild = (hoursPerWeek: number) => {
      const plan = planSeason(
        input({ availability: { ...input().availability, hoursPerWeek } })
      )
      const build = plan.phases.find((phase) => phase.kind === 'build')
      return Math.max(
        ...(build?.weeks ?? []).map(
          (week) => week.workouts.filter((w) => w.kind === 'hard').length
        )
      )
    }

    expect(hardInBuild(3.5)).toBe(1)
    expect(hardInBuild(8)).toBe(2)
  })

  it('grows the long run towards the Goal Event, never past three hours for a marathon', () => {
    const plan = planSeason(
      input({
        availability: { ...input().availability, hoursPerWeek: 14 },
        goalEvents: [
          goalEvent({
            id: 'marathon',
            date: '2027-05-30',
            distanceMeters: 42_195,
          }),
        ],
        recentActivities: [],
      })
    )
    const longRuns = trainingOf(plan).filter(
      (w) => w.kind === 'long' && w.sport === 'running'
    )
    const longest = Math.max(...longRuns.map((w) => w.minutes))

    expect(longest).toBeLessThanOrEqual(180)
    expect(longest).toBeGreaterThan(longRuns[0]?.minutes ?? 0)
  })
})
