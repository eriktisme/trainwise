import { describe, expect, it } from 'vitest'

import { dayNumber, weekdayIndex } from './days'
import {
  goalEvent,
  history,
  input,
  trainingOf,
  weeksOf,
} from './examples'
import { planSeason } from './plan-season'
import { hardDaysOf } from './week'

const weekdayOf = (date: string) => weekdayIndex(dayNumber(date))

describe('filling a Week', () => {
  it('keeps hard days at least a day apart, planning fewer when the free days sit side by side', () => {
    const plan = planSeason(
      input({
        availability: {
          hoursPerWeek: 8,
          preferredDays: (
            ['tuesday', 'wednesday', 'saturday', 'sunday'] as const
          ).map((day) => ({ day, times: ['morning' as const] })),
          doubleDays: [],
          gymAccess: false,
        },
        goalEvents: [goalEvent({ date: '2027-02-28' })],
        recentActivities: history(400),
      })
    )
    const hardDays = trainingOf(plan)
      .filter((w) => w.kind === 'hard')
      .map((w) => dayNumber(w.date))

    expect(hardDays.length).toBeGreaterThan(5)
    hardDays
      .slice(1)
      .forEach((day, i) =>
        expect(day - (hardDays[i] ?? 0)).toBeGreaterThanOrEqual(2)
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
    const strengthDays = (doubleDays: ('tuesday' | 'thursday')[]) => {
      const plan = planSeason(
        input({
          availability: {
            ...input().availability,
            gymAccess: true,
            doubleDays,
          },
        })
      )
      const workouts = trainingOf(plan)
      const strength = workouts.filter((w) => w.kind === 'strength')
      expect(strength.length).toBeGreaterThan(3)
      return strength.map((session) => ({
        onHardDay: workouts.some(
          (w) => w.date === session.date && w.kind === 'hard'
        ),
        beforeKeyDay: workouts.some(
          (w) =>
            dayNumber(w.date) === dayNumber(session.date) + 1 &&
            (w.kind === 'hard' || w.kind === 'long')
        ),
      }))
    }

    expect(strengthDays(['tuesday']).some((day) => day.onHardDay)).toBe(true)
    for (const day of strengthDays([]))
      expect(day).toEqual({ onHardDay: false, beforeKeyDay: false })
  })

  it('plans no strength without a gym', () => {
    const plan = planSeason(input())

    expect(trainingOf(plan).filter((w) => w.sport === 'strength')).toEqual([])
  })

  it('plans one hard session a Week in Build under four hours, and two from four hours', () => {
    const hardInBuild = (hoursPerWeek: number) => {
      const plan = planSeason(
        input({
          availability: { ...input().availability, hoursPerWeek },
          goalEvents: [goalEvent({ date: '2027-02-28' })],
          recentActivities: history(400),
        })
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

  it('lets the long run grow to three hours for a marathon, never past', () => {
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
        recentActivities: history(700),
      })
    )
    const longRuns = trainingOf(plan).filter(
      (w) => w.kind === 'long' && w.sport === 'running'
    )
    const longest = Math.max(...longRuns.map((w) => w.minutes))

    expect(longest).toBe(180)
  })
})
