import { describe, expect, it } from 'vitest'

import {
  codesOf,
  goalEvent,
  history,
  input,
  trainingOf,
  weeksOf,
  workoutsOf,
} from './examples'
import { dayNumber, dayOf } from './days'
import type { GoalEvent } from './inputs'
import { loadingWeeksUpTo, planSeason } from './plan-season'

const phasesOf = (plan: ReturnType<typeof planSeason>) =>
  plan.phases.map((phase) => `${phase.kind} ${phase.weeks.length}`)

describe('the Phases of a season', () => {
  it('works back from the A Goal Event: Base, Build, Peak, Taper, then Recovery', () => {
    const plan = planSeason(input())

    expect(phasesOf(plan)).toEqual([
      'base 5',
      'build 8',
      'peak 2',
      'taper 2',
      'recovery 1',
    ])
    const taper = plan.phases[3]
    expect(taper?.weeks.at(-1)?.workouts.at(-1)).toMatchObject({
      kind: 'goal-event',
      goalEventId: 'half',
      date: '2027-05-02',
    })
  })

  it('tapers three Weeks for a marathon, two for a half marathon and one for a 10 km', () => {
    const taperOf = (distanceMeters: number) =>
      planSeason(
        input({ goalEvents: [goalEvent({ distanceMeters })] })
      ).phases.find((phase) => phase.kind === 'taper')?.weeks.length

    expect([taperOf(42_195), taperOf(21_097), taperOf(10_000)]).toEqual([
      3, 2, 1,
    ])
  })

  it('gives a recovery Week after every three loading Weeks of Base and Build', () => {
    const plan = planSeason(input())
    const kinds = plan.phases
      .filter((phase) => phase.kind === 'base' || phase.kind === 'build')
      .flatMap((phase) => phase.weeks.map((week) => week.kind))

    expect(kinds.slice(0, 8)).toEqual([
      'loading',
      'loading',
      'loading',
      'recovery',
      'loading',
      'loading',
      'loading',
      'recovery',
    ])
  })

  it('keeps the recovery Week of a plan drafted again on the Monday it falls, after three loading Weeks lived', () => {
    const first = planSeason(input())
    const weeks = weeksOf(first)
    const recovery = weeks.findIndex((week) => week.kind === 'recovery')
    const startsOn = weeks[recovery]?.startsOn ?? ''
    const again = planSeason(
      input({
        startsOn,
        recentActivities: history(300, ['running', 'cycling'], startsOn),
        loadingWeeksBefore: loadingWeeksUpTo(input(), first, startsOn),
      })
    )

    expect(weeksOf(again).map((week) => week.kind)).toEqual(
      weeks.slice(recovery).map((week) => week.kind)
    )
  })

  it('lightens the Week of a B Goal Event inside the season, and anchors one after the last A on its own build', () => {
    const plan = planSeason(
      input({
        goalEvents: [
          goalEvent(),
          goalEvent({
            id: 'b-ten',
            date: '2027-03-14',
            distanceMeters: 10_000,
            priority: 'B',
          }),
          goalEvent({
            id: 'b-ride',
            date: '2027-08-01',
            sport: 'cycling',
            distanceMeters: 120_000,
            priority: 'B',
          }),
        ],
      })
    )
    const bWeek = weeksOf(plan).find((week) => week.startsOn === '2027-03-08')

    expect(bWeek?.kind).toBe('b-event')
    expect(codesOf(bWeek?.reasons ?? [])).toContain('b-event-mini-taper')
    expect(plan.tradeOffs).toContainEqual({
      code: 'anchored-on-lower-priority',
      params: { goalEvent: 'b-ride', priority: 'B' },
    })
    expect(phasesOf(plan).slice(-3)).toEqual([
      'peak 2',
      'taper 1',
      'recovery 1',
    ])
  })

  it('shows the trade-off rather than refusing when two A Goal Events are too close to recover and taper between', () => {
    const plan = planSeason(
      input({
        goalEvents: [
          goalEvent({
            id: 'marathon',
            date: '2027-04-25',
            distanceMeters: 42_195,
          }),
          goalEvent({
            id: 'ride',
            date: '2027-05-06',
            sport: 'cycling',
            distanceMeters: 200_000,
          }),
        ],
      })
    )

    expect(plan.tradeOffs).toEqual(
      expect.arrayContaining([
        {
          code: 'recovery-cut-short',
          params: { goalEvent: 'marathon', weeks: 1, wanted: 2, for: 'ride' },
        },
        {
          code: 'taper-cut-short',
          params: { goalEvent: 'ride', weeks: 1, wanted: 2, for: 'marathon' },
        },
        {
          code: 'a-events-compete',
          params: { first: 'marathon', second: 'ride', daysApart: 11 },
        },
      ])
    )
    expect(
      workoutsOf(plan).filter((w) => w.kind === 'goal-event')
    ).toHaveLength(2)
  })

  it('weighs two close Goal Events by Priority, then by whether they share a Sport', () => {
    // A marathon, then a second Goal Event three weeks on: two Weeks of recovery and a two-Week taper do not both fit.
    const weighed = (second: Partial<GoalEvent>) => {
      const plan = planSeason(
        input({
          goalEvents: [
            goalEvent({
              id: 'marathon',
              date: '2027-04-25',
              distanceMeters: 42_195,
            }),
            goalEvent({ id: 'second', date: '2027-05-16', ...second }),
          ],
        })
      )
      return {
        phases: phasesOf(plan).slice(-3),
        by: plan.tradeOffs.find(({ code }) => code === 'goal-events-weighed')
          ?.params.by,
      }
    }

    // In another Sport, the ride keeps its taper and the marathon one Week of recovery.
    expect(weighed({ sport: 'cycling', distanceMeters: 200_000 })).toEqual({
      phases: ['recovery 1', 'taper 2', 'recovery 1'],
      by: 'other-sport',
    })
    // Running again, the legs recover in full first.
    expect(weighed({ distanceMeters: 42_195 })).toEqual({
      phases: ['recovery 2', 'taper 1', 'recovery 2'],
      by: 'same-sport',
    })
    // A B Goal Event fits around the A, raced in the last Week of its recovery when nothing is left.
    expect(
      weighed({
        sport: 'cycling',
        distanceMeters: 200_000,
        priority: 'B',
        date: '2027-05-09',
      })
    ).toEqual({
      phases: ['taper 3', 'recovery 2', 'recovery 1'],
      by: 'priority',
    })
  })

  it('races a B Goal Event inside an A’s taper with no lighter Week of its own, and says so', () => {
    const plan = planSeason(
      input({
        goalEvents: [
          goalEvent({ id: 'tune-up', date: '2027-04-11', priority: 'B' }),
          goalEvent({
            id: 'marathon',
            date: '2027-04-25',
            distanceMeters: 42_195,
          }),
        ],
      })
    )

    expect(plan.tradeOffs).toContainEqual({
      code: 'b-event-in-taper',
      params: { goalEvent: 'tune-up', before: 'marathon' },
    })
    expect(phasesOf(plan).slice(-2)).toEqual(['taper 3', 'recovery 2'])
  })

  it('plans no running for a week after a marathon', () => {
    const plan = planSeason(
      input({
        goalEvents: [
          goalEvent({
            id: 'marathon',
            date: '2027-04-25',
            distanceMeters: 42_195,
          }),
        ],
      })
    )
    const week = trainingOf(plan).filter(
      (w) => w.date > '2027-04-25' && w.date <= '2027-05-02'
    )

    expect(week.length).toBeGreaterThan(0)
    expect(week.filter((w) => w.sport === 'running')).toEqual([])
  })

  it('plans no running, hard or easy, in the days after a running race, even where the Week wants a hard run', () => {
    const plan = planSeason(
      input({
        goalEvents: [
          goalEvent(),
          goalEvent({
            id: 'b-marathon',
            date: '2027-03-13',
            distanceMeters: 42_195,
            priority: 'B',
          }),
        ],
      })
    )
    const rest = trainingOf(plan).filter(
      (w) => w.date > '2027-03-13' && w.date <= '2027-03-20'
    )

    expect(rest.length).toBeGreaterThan(0)
    expect(rest.filter((w) => w.sport === 'running')).toEqual([])
  })

  it('builds a Week with two A Goal Events towards the one first by Priority, then date, then Sport, never by ID', () => {
    const plan = planSeason(
      input({
        goalEvents: [
          goalEvent({ id: 'a-run', date: '2027-05-02' }),
          goalEvent({
            id: 'z-ride',
            date: '2027-05-02',
            sport: 'cycling',
            distanceMeters: 100_000,
          }),
        ],
      })
    )

    expect(plan.phases[0]?.reasons).toEqual([
      { code: 'worked-back-from', params: { goalEvent: 'z-ride' } },
    ])
  })

  it('counts a B Goal Event in the Week as one of its hard sessions, as a C one', () => {
    const plan = planSeason(
      input({
        availability: { ...input().availability, hoursPerWeek: 8 },
        goalEvents: [
          goalEvent(),
          goalEvent({
            id: 'b-ten',
            date: '2027-03-14',
            distanceMeters: 10_000,
            priority: 'B',
          }),
        ],
      })
    )
    const bWeek = weeksOf(plan).find((week) => week.startsOn === '2027-03-08')

    expect(bWeek?.workouts.filter((w) => w.kind === 'hard')).toEqual([])
  })

  it('plans no long session before a B race in its Week, since the race is that Week’s long effort', () => {
    const plan = planSeason(
      input({
        goalEvents: [
          goalEvent(),
          goalEvent({
            id: 'b-ten',
            date: '2027-03-13',
            distanceMeters: 10_000,
            priority: 'B',
          }),
        ],
      })
    )
    const bWeek = weeksOf(plan).find((week) => week.startsOn === '2027-03-08')

    expect(
      bWeek?.workouts.filter((w) => w.kind === 'long' && w.date < '2027-03-13')
    ).toEqual([])
    expect(bWeek?.reasons).toContainEqual({
      code: 'no-long-before-b-race',
      params: { goalEvent: 'b-ten' },
    })
  })

  it('counts no loading Weeks before a Draft made before the plan in force or after it ran out', () => {
    const first = input({ goalEvents: [], loadingWeeksBefore: 2 })
    const plan = planSeason(first)
    const last = weeksOf(plan).at(-1)?.startsOn ?? ''

    expect(
      weeksOf(plan)
        .slice(-2)
        .map((week) => week.kind)
    ).toEqual(['loading', 'loading'])
    expect([
      loadingWeeksUpTo(first, plan, '2026-12-30'),
      loadingWeeksUpTo(first, plan, dayOf(dayNumber(last) + 21)),
    ]).toEqual([0, 0])
  })

  it('refuses a date that is not on the calendar', () => {
    expect(() => planSeason(input({ startsOn: '2027-02-30' }))).toThrow(
      '2027-02-30 is not a calendar date.'
    )
  })

  it('plans twelve Weeks of Base from the Sport trained most when there is no Goal Event', () => {
    const plan = planSeason(input({ goalEvents: [] }))

    expect(phasesOf(plan)).toEqual(['base 12'])
    expect(codesOf(plan.tradeOffs)).toContain('no-goal-event')
  })
})
