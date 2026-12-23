import { describe, expect, it } from 'vitest'

import { dayNumber, WEEKDAYS, weekdayIndex } from './days'
import {
  codesOf,
  goalEvent,
  history,
  input,
  trainingOf,
  weeksOf,
} from './examples'
import { SCENARIOS } from './golden/scenarios'
import type { PlanInput } from './inputs'
import { planSeason } from './plan-season'
import { dayRule } from './calendar'
import { THRESHOLDS } from './examples'
import { reason } from './plan'
import { fillWeek, hardDaysOf, type WeekRequest, withStrength } from './week'

const weekdayOf = (date: string) => weekdayIndex(dayNumber(date))

describe('filling a Week', () => {
  it('holds two mobility sessions apart after easy sessions for an Athlete who chose it, and is otherwise the Week without', () => {
    const planned = (sports: PlanInput['sports']) =>
      weeksOf(
        planSeason(
          input({
            sports,
            recentActivities: history(300, ['running']),
            availability: { ...input().availability, hoursPerWeek: 10 },
          })
        )
      )[0]
    const week = planned(['running', 'mobility'])
    const mobility = week?.workouts.filter((w) => w.kind === 'mobility')

    expect(
      mobility?.map((w) => [w.date, w.minutes, w.reasons[1]?.params.after])
    ).toEqual([
      ['2027-01-06', 20, 'easy'],
      ['2027-01-09', 20, 'easy'],
    ])
    expect(week?.workouts.filter((w) => w.kind !== 'mobility')).toEqual(
      planned(['running'])?.workouts
    )
  })

  it('keeps strength off a Sunday before a Monday that may be hard, unless the Week has no other day for it', () => {
    const plan = planSeason(
      input({
        availability: {
          hoursPerWeek: 6,
          preferredDays: (['monday', 'saturday', 'sunday'] as const).map(
            (day) => ({ day, times: ['morning' as const] })
          ),
          doubleDays: ['sunday'],
          gymAccess: true,
        },
        goalEvents: [
          goalEvent({
            date: '2027-02-28',
            sport: 'cycling',
            distanceMeters: 100_000,
          }),
        ],
        recentActivities: history(300),
      })
    )
    // Saturday holds the long ride, so Monday is the only other day strength could take; a hard Sunday takes it as its second session.
    for (const { startsOn, workouts } of weeksOf(plan)) {
      const on = (weekday: number, kind: string) =>
        workouts.some((w) => weekdayOf(w.date) === weekday && w.kind === kind)
      if (on(6, 'strength') && !on(6, 'hard'))
        expect(on(0, 'hard'), `${startsOn} Sunday strength`).toBe(true)
    }
  })

  it('moves strength off a Sunday before a Monday that may be hard once the hard-share cap frees another day', () => {
    // From a random season: Monday's hard ride holds the only free day until the cap takes it.
    const monday = dayNumber('2027-05-17')
    const calendar = {
      startsOn: monday,
      availability: {
        hoursPerWeek: 18,
        preferredDays: (['monday', 'saturday', 'sunday'] as const).map(
          (day) => ({ day, times: ['morning' as const] })
        ),
        doubleDays: ['sunday' as const],
        gymAccess: true,
      },
      interruptions: [],
      goalEvents: [],
      sports: ['running', 'cycling'] as const,
      strength: true,
    }
    const { workouts } = fillWeek({
      days: WEEKDAYS.map((_, i) => dayRule(calendar, monday + i)),
      anchorSport: 'cycling',
      shares: { cycling: 0.6, running: 0.4 },
      anchor: null,
      longSessions: true,
      hardTemplates: ['sweet-spot-ride'],
      strength: 'strength-endurance',
      progress: 0.05,
      target: 98,
      ceiling: 146,
      mostMinutes: 1080,
      keyDayBefore: false,
      strengthDayBefore: false,
      hardAfter: true,
      eventDay: null,
      bRace: null,
      thresholds: [],
      strengthHistory: [],
      purpose: reason('purpose', { phase: 'base', weekKind: 'loading' }),
      share: 1,
    })

    expect(
      workouts.filter((w) => w.kind === 'strength').map((w) => w.date)
    ).toEqual(['2027-05-17'])
  })

  it('gives riding or running the only time a Week has, where strength would otherwise stand alone, and counts a race as that time', () => {
    const monday = dayNumber('2027-05-17')
    const request = (sunday: 'race' | 'rest'): WeekRequest => {
      const calendar = {
        startsOn: monday,
        availability: {
          hoursPerWeek: 1,
          preferredDays: (['tuesday', 'saturday', 'sunday'] as const).map(
            (day) => ({ day, times: ['morning' as const] })
          ),
          doubleDays: [],
          gymAccess: true,
        },
        interruptions: [],
        goalEvents:
          sunday === 'race'
            ? [goalEvent({ date: '2027-05-23', priority: 'C' })]
            : [],
        sports: ['running', 'cycling'] as const,
        strength: true,
      }
      return {
        days: WEEKDAYS.map((_, i) => dayRule(calendar, monday + i)),
        anchorSport: 'running',
        shares: { running: 0.6, cycling: 0.4 },
        anchor: null,
        longSessions: false,
        hardTemplates: [],
        strength: 'strength-maintenance',
        progress: 0,
        target: 40,
        ceiling: 40,
        mostMinutes: 60,
        keyDayBefore: false,
        strengthDayBefore: false,
        hardAfter: false,
        eventDay: null,
        bRace: null,
        thresholds: THRESHOLDS,
        strengthHistory: [],
        purpose: reason('purpose', { phase: 'base', weekKind: 'recovery' }),
        share: 1,
      }
    }
    const kinds = (week: { workouts: readonly { kind: string }[] }) =>
      week.workouts.map(({ kind }) => kind)

    expect(kinds(withStrength(request('rest')))).toEqual(['strength'])
    const week = fillWeek(request('rest'))
    expect(kinds(week)).toEqual(['easy'])
    expect(week.reasons.map(({ code }) => code)).toContain('strength-made-way')
    expect(kinds(fillWeek(request('race')))).toEqual(['strength', 'goal-event'])
  })

  it('turns strength back, rather than blaming the trim, when a day the hard-share cap freed would keep it but cost the Week', () => {
    // From a random season: Monday and Saturday, and the load limit, not the hours, keep the Week small.
    const monday = dayNumber('2024-07-22')
    const calendar = {
      startsOn: monday,
      availability: {
        hoursPerWeek: 8,
        preferredDays: (['monday', 'saturday'] as const).map((day) => ({
          day,
          times: ['morning' as const],
        })),
        doubleDays: [],
        gymAccess: false,
      },
      interruptions: [],
      goalEvents: [],
      sports: ['running', 'cycling'] as const,
      strength: true,
    }
    const { reasons } = fillWeek({
      days: WEEKDAYS.map((_, i) => dayRule(calendar, monday + i)),
      anchorSport: 'running',
      shares: { running: 0.6, cycling: 0.4 },
      anchor: null,
      longSessions: true,
      hardTemplates: ['tempo-run'],
      strength: 'bodyweight-strength',
      progress: 0,
      target: 92,
      ceiling: 92,
      mostMinutes: 480,
      keyDayBefore: false,
      strengthDayBefore: false,
      hardAfter: false,
      eventDay: null,
      bRace: null,
      thresholds: [],
      strengthHistory: [],
      purpose: reason('purpose', { phase: 'base', weekKind: 'loading' }),
      share: 0.95,
    })

    expect(reasons.map(({ code }) => code)).toContain('strength-turned-back')
    expect(reasons.map(({ code }) => code)).not.toContain('strength-trimmed')
  })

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

  it('never puts a hard session on a Monday after a hard or long Sunday', () => {
    const days = [0, 2, 4, 6]

    expect(hardDaysOf([days, days], [], true)).not.toContain(0)
    expect(hardDaysOf([days, days], [], false)).toContain(0)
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

  it('puts strength on a hard day with room for two, or else never on the day before a hard session, and before a long one only when no other day fits', () => {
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
      const dayAfter = (date: string, kind: string) =>
        workouts.some(
          (w) => dayNumber(w.date) === dayNumber(date) + 1 && w.kind === kind
        )
      return strength.map((session) => ({
        onHardDay: workouts.some(
          (w) => w.date === session.date && w.kind === 'hard'
        ),
        beforeHard: dayAfter(session.date, 'hard'),
        beforeLong: dayAfter(session.date, 'long'),
        onlyDayLeft: codesOf(session.reasons).includes(
          'strength-before-long-session'
        ),
      }))
    }

    expect(strengthDays(['tuesday']).some((day) => day.onHardDay)).toBe(true)
    for (const day of strengthDays([])) {
      expect(day.onHardDay || day.beforeHard).toBe(false)
      expect(day.beforeLong).toBe(day.onlyDayLeft)
    }
  })

  it('puts strength before a long session when no other day is free, and never says a Week that turned it back had no room', () => {
    for (const scenario of ['two-event', 'chosen-sports']) {
      const athlete = SCENARIOS[scenario] as PlanInput
      const { preferredDays, doubleDays } = athlete.availability
      const slotsOn = (n: number) => {
        const weekday = WEEKDAYS[weekdayIndex(n)]
        if (!preferredDays.some(({ day }) => day === weekday)) return 0
        return weekday !== undefined && doubleDays.includes(weekday) ? 2 : 1
      }
      const weeks = weeksOf(planSeason(athlete)).filter((week) =>
        week.workouts.some((w) => w.kind === 'hard')
      )
      // A day the fallback could take: a training day with only easy sessions, before a long session that no hard session or Goal Event shares.
      const fallbackDay = (week: (typeof weeks)[number]) => {
        const on = (n: number) =>
          week.workouts.filter((w) => dayNumber(w.date) === n)
        const monday = dayNumber(week.startsOn)
        return [0, 1, 2, 3, 4, 5].some((i) => {
          const today = on(monday + i)
          const tomorrow = on(monday + i + 1)
          return (
            slotsOn(monday + i) > 0 &&
            today.every((w) => w.kind === 'easy') &&
            tomorrow.some((w) => w.kind === 'long') &&
            !tomorrow.some((w) => w.kind === 'hard' || w.kind === 'goal-event')
          )
        })
      }
      const beforeLong = weeks.filter((week) =>
        week.workouts.some((w) =>
          codesOf(w.reasons).includes('strength-before-long-session')
        )
      )

      expect(beforeLong.length).toBeGreaterThan(3)
      // A day strength turned back from is still a day it could take, so the Week never says it had no room.
      for (const week of weeks)
        if (codesOf(week.reasons).includes('strength-no-room'))
          expect({
            week: week.startsOn,
            couldTake: fallbackDay(week),
          }).toEqual({
            week: week.startsOn,
            couldTake: false,
          })
    }
  })

  it('never lets strength before a long session cost the Week a long or hard session', () => {
    const availability = {
      hoursPerWeek: 7.5,
      preferredDays: (
        [
          'tuesday',
          'wednesday',
          'thursday',
          'friday',
          'saturday',
          'sunday',
        ] as const
      ).map((day) => ({ day, times: ['morning' as const] })),
      doubleDays: ['wednesday' as const],
      gymAccess: true,
    }
    const monday = dayNumber('2027-05-17')
    const calendar = {
      startsOn: monday,
      availability,
      interruptions: [],
      goalEvents: [],
      sports: ['running', 'cycling'] as const,
      strength: true,
    }
    const request = (target: number): WeekRequest => ({
      days: WEEKDAYS.map((_, i) => dayRule(calendar, monday + i)),
      anchorSport: 'running',
      shares: { running: 0.6, cycling: 0.4 },
      anchor: null,
      longSessions: true,
      hardTemplates: ['vo2max-run', 'threshold-ride'],
      strength: 'strength-maintenance',
      progress: 0.5,
      target,
      ceiling: 1000,
      mostMinutes: availability.hoursPerWeek * 60,
      keyDayBefore: false,
      strengthDayBefore: false,
      hardAfter: false,
      eventDay: null,
      bRace: null,
      thresholds: THRESHOLDS,
      strengthHistory: [],
      purpose: reason('purpose', { phase: 'peak', weekKind: 'peak' }),
      share: 1,
    })
    const count = (workouts: readonly { kind: string }[], kind: string) =>
      workouts.filter((w) => w.kind === kind).length
    let beforeLong = 0

    for (let target = 250; target <= 450; target += 5) {
      const placed = fillWeek(request(target)).workouts
      const without = fillWeek({ ...request(target), strength: null }).workouts
      if (
        placed.some((w) =>
          codesOf(w.reasons).includes('strength-before-long-session')
        )
      )
        beforeLong += 1

      expect(count(placed, 'long')).toBeGreaterThanOrEqual(
        count(without, 'long')
      )
      expect(count(placed, 'hard')).toBeGreaterThanOrEqual(
        count(without, 'hard')
      )
    }
    expect(beforeLong).toBeGreaterThan(0)
  })

  it('never calls a long session too short when the Week, filled again, holds its least in easy time', () => {
    const monday = dayNumber('2028-01-24')
    const calendar = {
      startsOn: monday,
      availability: {
        hoursPerWeek: 4.5,
        preferredDays: (['tuesday', 'thursday'] as const).map((day) => ({
          day,
          times: ['morning' as const],
        })),
        doubleDays: ['tuesday' as const, 'thursday' as const],
        gymAccess: false,
      },
      interruptions: [],
      goalEvents: [],
      sports: ['running', 'cycling'] as const,
      strength: false,
    }
    const week = fillWeek({
      days: WEEKDAYS.map((_, i) => dayRule(calendar, monday + i)),
      anchorSport: 'cycling',
      shares: { cycling: 0.6, running: 0.4 },
      anchor: goalEvent({ date: '2028-02-14', sport: 'cycling' }),
      longSessions: true,
      hardTemplates: ['threshold-ride', 'threshold-run'],
      strength: null,
      progress: 1,
      target: 250,
      ceiling: 257,
      mostMinutes: 270,
      keyDayBefore: false,
      strengthDayBefore: false,
      hardAfter: false,
      eventDay: null,
      bRace: null,
      thresholds: THRESHOLDS,
      strengthHistory: [],
      purpose: reason('purpose', { phase: 'build', weekKind: 'loading' }),
      share: 1.07,
    })

    for (const { code, params } of week.reasons)
      if (code === 'long-too-short')
        expect(params.minutes).toBeLessThan(Number(params.least))
  })

  it('numbers the hard sessions of a Week in the order of their days', () => {
    const plan = planSeason(
      input({
        startsOn: '2027-03-28',
        goalEvents: [
          goalEvent({
            id: 'b',
            date: '2027-04-13',
            distanceMeters: 42_195,
            priority: 'B',
          }),
          goalEvent({ id: 'a', date: '2027-04-28', distanceMeters: 5_000 }),
        ],
        availability: {
          hoursPerWeek: 5,
          preferredDays: (
            ['tuesday', 'wednesday', 'saturday', 'sunday'] as const
          ).map((day) => ({ day, times: ['morning' as const] })),
          doubleDays: [],
          gymAccess: false,
        },
        // A ride with no load still makes cycling one of the Sports, so the Week holds a hard ride and a hard run.
        recentActivities: [
          ...[182, 66, 94, 134, 205, 5, 160].map((trainingLoad) => ({
            on: '2027-03-21',
            sport: 'running' as const,
            trainingLoad,
          })),
          { on: '2027-03-27', sport: 'cycling', trainingLoad: 0 },
        ],
      })
    )

    for (const week of weeksOf(plan)) {
      const numbers = week.workouts.flatMap((w) =>
        w.reasons.flatMap(({ code, params }) =>
          code === 'hard-session' ? [params.number] : []
        )
      )
      expect(numbers).toEqual(numbers.map((_, i) => i + 1))
    }
  })

  it('holds no day for a long session too short to plan, so strength never waits on one', () => {
    const workouts = trainingOf(planSeason(SCENARIOS['two-event'] as PlanInput))
    const beforeLong = workouts.filter(
      (w) =>
        w.kind === 'strength' &&
        codesOf(w.reasons).includes('strength-before-long-session')
    )

    expect(beforeLong.length).toBeGreaterThan(0)
    for (const session of beforeLong)
      expect(
        workouts.some(
          (w) =>
            dayNumber(w.date) === dayNumber(session.date) + 1 &&
            w.kind === 'long'
        )
      ).toBe(true)
  })

  it('stops saying strength is before a long session once trimming to the load limit takes that long session away', () => {
    const monday = dayNumber('2027-05-17')
    const calendar = {
      startsOn: monday,
      availability: {
        hoursPerWeek: 10,
        preferredDays: (['tuesday', 'saturday', 'sunday'] as const).map(
          (day) => ({ day, times: ['morning' as const] })
        ),
        doubleDays: [],
        gymAccess: true,
      },
      interruptions: [],
      goalEvents: [],
      sports: ['running'] as const,
      strength: true,
    }
    let strengthWithoutLong = 0

    for (let ceiling = 60; ceiling <= 140; ceiling += 2) {
      const { workouts } = fillWeek({
        days: WEEKDAYS.map((_, i) => dayRule(calendar, monday + i)),
        anchorSport: 'running',
        shares: { running: 1 },
        anchor: null,
        longSessions: true,
        hardTemplates: ['vo2max-run'],
        strength: 'strength-maintenance',
        progress: 0.5,
        target: 250,
        ceiling,
        mostMinutes: 600,
        keyDayBefore: false,
        strengthDayBefore: false,
        hardAfter: false,
        eventDay: null,
        bRace: null,
        thresholds: THRESHOLDS,
        strengthHistory: [],
        purpose: reason('purpose', { phase: 'base', weekKind: 'loading' }),
        share: 1,
      })
      const strength = workouts.find((w) => w.kind === 'strength')
      if (strength === undefined) continue
      const longNext = workouts.some(
        (w) =>
          w.kind === 'long' &&
          dayNumber(w.date) === dayNumber(strength.date) + 1
      )
      if (!longNext) strengthWithoutLong += 1

      expect(
        codesOf(strength.reasons).includes('strength-before-long-session')
      ).toBe(longNext)
    }
    expect(strengthWithoutLong).toBeGreaterThan(0)
  })

  it('plans a long session that shows as its least minutes, rather than dropping one a minute short of them', () => {
    const scenario = SCENARIOS['two-event'] as PlanInput
    const plan = planSeason({
      ...scenario,
      availability: { ...scenario.availability, hoursPerWeek: 5.5 },
    })
    const week = weeksOf(plan).find(({ startsOn }) => startsOn === '2027-04-19')

    expect(
      week?.workouts.flatMap((w) =>
        w.kind === 'long' ? [[w.sport, w.minutes]] : []
      )
    ).toContainEqual(['running', 50])
  })

  it('puts the opener before the Goal Event in its Week, and none after it', () => {
    const eventWeek = (date: string) => {
      const plan = planSeason(
        input({
          availability: { ...input().availability, hoursPerWeek: 8 },
          goalEvents: [goalEvent({ id: 'ten', date, distanceMeters: 10_000 })],
        })
      )
      return weeksOf(plan).find((week) => week.kind === 'event')
    }
    const early = eventWeek('2027-05-04')
    const late = eventWeek('2027-05-09')

    expect(early?.workouts.filter((w) => w.kind === 'hard')).toEqual([])
    expect(codesOf(early?.reasons ?? [])).toContain('hard-sessions-reduced')
    const opener = late?.workouts.filter((w) => w.kind === 'hard') ?? []
    expect(opener).toHaveLength(1)
    expect(opener[0]?.date).toMatch(/^2027-05-0[3-8]$/)
    expect(codesOf(opener[0]?.reasons ?? [])).toContain('opener')
  })

  it('plans no hard session the day after a long one, across Sports and Weeks', () => {
    expect(hardDaysOf([[6]], [5], false)).toEqual([null])

    const plan = planSeason(
      input({
        availability: {
          hoursPerWeek: 10,
          preferredDays: WEEKDAYS.map((day) => ({
            day,
            times: ['morning' as const],
          })),
          doubleDays: [],
          gymAccess: false,
        },
        goalEvents: [goalEvent({ date: '2027-03-28' })],
        recentActivities: history(450),
      })
    )
    const workouts = trainingOf(plan)
    const longDays = new Set(
      workouts.filter((w) => w.kind === 'long').map((w) => dayNumber(w.date))
    )
    const hard = workouts.filter((w) => w.kind === 'hard')

    expect(hard.some((w) => weekdayOf(w.date) === 0)).toBe(true)
    for (const w of hard)
      expect(longDays.has(dayNumber(w.date) - 1)).toBe(false)
  })

  it('keeps the approved hard sessions under the 40% cap by shortening them, dropping one only when its shortest form does not fit', () => {
    const plan = planSeason(
      input({
        goalEvents: [goalEvent({ date: '2027-03-28' })],
      })
    )
    const build = plan.phases.find((phase) => phase.kind === 'build')
    const loading = build?.weeks.filter((week) => week.kind === 'loading') ?? []
    const hard = loading.flatMap((week) =>
      week.workouts.filter((w) => w.kind === 'hard')
    )

    expect(
      loading.every(
        (week) => week.workouts.filter((w) => w.kind === 'hard').length === 2
      )
    ).toBe(true)
    expect(
      hard.some((w) => codesOf(w.reasons).includes('hard-shortened'))
    ).toBe(true)
    for (const week of loading)
      expect(
        week.workouts
          .filter((w) => w.kind === 'hard')
          .reduce(
            (sum, w) => sum + ('trainingLoad' in w ? w.trainingLoad : 0),
            0
          )
      ).toBeLessThanOrEqual(0.4 * week.target)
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

describe("a Workout's reasons for its length", () => {
  it('names a Goal Event as the cap of a long session only when one in its Sport sets it', () => {
    const capOf = (plan: ReturnType<typeof planSeason>) =>
      trainingOf(plan).flatMap(({ reasons }) =>
        reasons.filter(({ code }) => code === 'long-capped')
      )
    const busy = {
      hoursPerWeek: 12,
      preferredDays: WEEKDAYS.map((day) => ({
        day,
        times: ['morning' as const],
      })),
      doubleDays: [],
      gymAccess: false,
    }
    const tenK = goalEvent({ distanceMeters: 10_000 })

    const without = capOf(
      planSeason(
        input({
          goalEvents: [
            goalEvent({
              id: 'sportive',
              sport: 'cycling',
              distanceMeters: 100_000,
            }),
          ],
          availability: busy,
          recentActivities: history(600, ['running']),
        })
      )
    ).filter(({ params }) => params.most === 75)
    const towards = capOf(
      planSeason(
        input({
          goalEvents: [tenK],
          availability: busy,
          recentActivities: history(600, ['running']),
        })
      )
    )

    expect(without.length).toBeGreaterThan(0)
    expect(without.every(({ params }) => params.goalEvent === undefined)).toBe(
      true
    )
    expect(towards.length).toBeGreaterThan(0)
    expect(towards.every(({ params }) => params.goalEvent === tenK.id)).toBe(
      true
    )
  })

  it('says what share of the training level a ramp-capped Week aimed for, not the growth it wanted', () => {
    const capped = Object.values(SCENARIOS)
      .flatMap((scenario) => weeksOf(planSeason(scenario)))
      .filter((week) => codesOf(week.reasons).includes('ramp-capped'))
    const loads = capped.flatMap((week) =>
      week.workouts.flatMap(({ reasons }) =>
        reasons.filter(({ code }) => code === 'week-load')
      )
    )

    expect(loads.length).toBeGreaterThan(0)
    expect(loads.every(({ params }) => Number(params.share) < 1.07)).toBe(true)
  })
})
