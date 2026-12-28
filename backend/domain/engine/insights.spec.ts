import { WIN_DAYS as sharedWinDays } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import {
  type InsightInput,
  moreAvailabilityFor,
  noticeInsights,
  WIN_DAYS,
} from './insights'
import type { Phase, Workout } from './plan'

const TODAY = '2027-03-01' // a Monday

const day = (offset: number) =>
  new Date(Date.parse(`${TODAY}T00:00:00Z`) + offset * 86_400_000)
    .toISOString()
    .slice(0, 10)

const input = (over: Partial<InsightInput> = {}): InsightInput => ({
  today: TODAY,
  loads: [],
  readiness: [],
  missed: [],
  forecasts: [],
  thresholds: [],
  races: [],
  goalEventAhead: true,
  approved: [],
  phases: [],
  done: [],
  moreAvailability: [],
  thresholdTests: [],
  bests: [],
  ...over,
})

const kinds = (over: Partial<InsightInput>) =>
  noticeInsights(input(over)).map(({ kind, subject }) => `${kind} ${subject}`)

// Six weeks at 40 a day, then each of the four Weeks before today heavier by `step` a day.
const building = (step: number) =>
  Array.from({ length: 70 }, (_, i) => {
    const week = Math.max(0, 4 - Math.floor((70 - i - 1) / 7))
    return { day: day(i - 70), trainingLoad: 40 + week * step }
  })

describe('noticing what the Athlete should know', () => {
  it('holds a Win as long as an Insight stays without access, in @repo/contracts', () => {
    expect(WIN_DAYS).toBe(sharedWinDays)
  })

  it('notices Fatigue rising at the end of four Weeks in a row, by a tenth in all, and not three', () => {
    expect(kinds({ loads: building(5) })).toEqual(['fatigue-rising fatigue'])
    // A lighter fourth Week, as the plan has it.
    const lighter = building(5).map((each, i) =>
      i >= 63 ? { ...each, trainingLoad: 30 } : each
    )
    expect(kinds({ loads: lighter })).toEqual([])
    // Rising, but by less than a tenth.
    expect(kinds({ loads: building(0.5) })).toEqual([])
  })

  it('notices three low mornings in a row, today or up to yesterday before today is judged, and not two', () => {
    const low = (days: number) =>
      Array.from({ length: days }, (_, i) => ({
        day: day(-i),
        judgement: 'go-easier' as const,
      }))
    expect(kinds({ readiness: low(3) })).toEqual([
      'low-readiness-mornings readiness',
    ])
    expect(kinds({ readiness: low(2) })).toEqual([])
    expect(kinds({ readiness: low(4).slice(1) })).toEqual([
      'low-readiness-mornings readiness',
    ])
    expect(
      kinds({
        readiness: [{ day: TODAY, judgement: 'ready' }, ...low(4).slice(1)],
      })
    ).toEqual([])
  })

  it('offers more Availability after two Weeks in a row above 120% of plan, fitting what was done, and not after one or while Fatigue rises', () => {
    // Two Weeks of 5 hours planned, the newer ending last Sunday.
    const week = (weekOf: string, doneLoad: number) => ({
      weekOf,
      plannedLoad: 300,
      doneLoad,
      plannedMinutes: 300,
    })
    const offer = (weeks: ReturnType<typeof week>[], loads = building(0)) =>
      moreAvailabilityFor({ today: TODAY, loads, weeks, hoursPerWeek: 5 })
    expect(offer([week(day(-14), 390), week(day(-7), 375)])).toEqual({
      weekOf: day(-7),
      from: 5,
      to: 6,
      share: 1.25,
    })
    expect(offer([week(day(-14), 345), week(day(-7), 375)])).toBeNull()
    // Not one after another.
    expect(offer([week(day(-21), 390), week(day(-7), 375)])).toBeNull()
    expect(
      offer([week(day(-14), 390), week(day(-7), 375)], building(5))
    ).toBeNull()

    const waiting = { weekOf: day(-7), from: 5, to: 6, share: 1.25 }
    expect(kinds({ moreAvailability: [waiting] })).toEqual([
      `more-availability ${day(-7)}`,
    ])
    expect(kinds({ moreAvailability: [waiting], loads: building(5) })).toEqual([
      'fatigue-rising fatigue',
    ])
  })

  it('notices three Missed Workouts on one weekday in four Weeks, unless most were missed on other days', () => {
    const tuesdays = [day(-6), day(-13), day(-20)]
    expect(kinds({ missed: tuesdays })).toEqual([
      'missed-workouts-pattern tuesday',
    ])
    expect(kinds({ missed: tuesdays.slice(1) })).toEqual([])
    expect(
      kinds({ missed: [...tuesdays, day(-5), day(-4), day(-3), day(-2)] })
    ).toEqual([])
    // Older than four Weeks.
    expect(kinds({ missed: [day(-6), day(-13), day(-34)] })).toEqual([])
  })

  it('notices a Forecast 2% slower than four weeks before once it misses a time Target', () => {
    const range = (likelySeconds: number) => ({
      fastestSeconds: likelySeconds - 60,
      likelySeconds,
      slowestSeconds: likelySeconds + 60,
    })
    const forecast = (likely: number, target: number) => ({
      goalEventId: 'race',
      targets: [
        {
          which: 'minimum' as const,
          target: { kind: 'time' as const, seconds: target },
          outlook: 'possible' as const,
        },
      ],
      onTheDay: range(likely),
      today: null,
      history: [{ weekOf: day(-28), onTheDay: range(3000), today: null }],
    })
    expect(kinds({ forecasts: [forecast(3060, 3050)] })).toEqual([
      'forecast-drifting race',
    ])
    expect(kinds({ forecasts: [forecast(3059, 3050)] })).toEqual([])
    expect(kinds({ forecasts: [forecast(3060, 3060)] })).toEqual([])
  })

  it('recaps a race for a week against its Forecast and Targets, then asks what is next once its recovery ends with nothing ahead', () => {
    // A 3:20 marathon, four easy days an hour: recovered 14 days on.
    const race = (date: string) => ({
      goalEventId: 'marathon',
      sport: 'running' as const,
      date,
      durationSeconds: 12_000,
      minimumTarget: { kind: 'time' as const, seconds: 12_600 },
      stretchTarget: { kind: 'time' as const, seconds: 11_700 },
      onTheDay: {
        fastestSeconds: 11_600,
        likelySeconds: 12_100,
        slowestSeconds: 12_600,
      },
    })
    const [recap] = noticeInsights(input({ races: [race(TODAY)] }))
    expect(recap?.reason.params).toMatchObject({
      forecast: 'within',
      minimum: 'met',
      stretch: 'missed',
    })
    expect(kinds({ races: [race(day(-6))] })).toEqual(['race-recap marathon'])
    expect(kinds({ races: [race(day(-14))] })).toEqual([])
    const nothingAhead = { races: [race(day(-15))], goalEventAhead: false }
    expect(kinds(nothingAhead)).toEqual(['next-goal-event marathon'])
    expect(kinds({ ...nothingAhead, goalEventAhead: true })).toEqual([])
  })

  it('notices a Threshold up for a week once its Proposal is approved, and none down or declined', () => {
    const approved = (on: string, to: number) => ({
      proposalId: 'p',
      sport: 'cycling' as const,
      measure: 'power' as const,
      from: 250,
      to,
      on,
    })
    expect(kinds({ approved: [approved(day(-6), 260)] })).toEqual([
      'threshold-up p',
    ])
    expect(kinds({ approved: [approved(day(-7), 260)] })).toEqual([])
    expect(kinds({ approved: [approved(TODAY, 240)] })).toEqual([])
  })

  it('notices a Forecast reaching its time Target for the first time, through the next week, while it still does', () => {
    const range = (likelySeconds: number) => ({
      fastestSeconds: likelySeconds - 60,
      likelySeconds,
      slowestSeconds: likelySeconds + 60,
    })
    const forecast = (weeks: readonly [number, number][], now: number) => ({
      goalEventId: 'race',
      targets: [
        {
          which: 'stretch' as const,
          target: { kind: 'time' as const, seconds: 3000 },
          outlook: 'likely' as const,
        },
      ],
      onTheDay: range(now),
      today: null,
      history: weeks.map(([offset, likely]) => ({
        weekOf: day(offset),
        onTheDay: range(likely),
        today: null,
      })),
    })
    const reached = forecast(
      [
        [-14, 3010],
        [-7, 2990],
        [0, 2995],
      ],
      2995
    )
    expect(kinds({ forecasts: [reached] })).toEqual([
      'forecast-reached-target race:stretch',
    ])
    // Slipped back since.
    expect(
      kinds({ forecasts: [{ ...reached, onTheDay: range(3001) }] })
    ).toEqual([])
    // In reach from the first week, or first reached two weeks ago.
    expect(kinds({ forecasts: [forecast([[-7, 2990]], 2990)] })).toEqual([])
    expect(
      kinds({
        forecasts: [
          forecast(
            [
              [-21, 3010],
              [-14, 2990],
            ],
            2990
          ),
        ],
      })
    ).toEqual([])
  })

  it('notices a Forecast whose today range narrowed past every week before, by 1% either side', () => {
    const range = (halfWidth: number) => ({
      fastestSeconds: 3000 * (1 - halfWidth),
      likelySeconds: 3000,
      slowestSeconds: 3000 * (1 + halfWidth),
    })
    const forecast = (from: number, to: number) => ({
      goalEventId: 'race',
      targets: [],
      onTheDay: null,
      today: range(to),
      history: [
        { weekOf: day(-7), onTheDay: null, today: range(from) },
        { weekOf: TODAY, onTheDay: null, today: range(to) },
      ],
    })
    expect(kinds({ forecasts: [forecast(0.05, 0.04)] })).toEqual([
      `forecast-narrowed race:${TODAY}`,
    ])
    expect(kinds({ forecasts: [forecast(0.05, 0.045)] })).toEqual([])
  })

  const workout = (date: string, minutes: number) =>
    ({ kind: 'long', sport: 'running', date, minutes }) as unknown as Workout
  const phase = (
    kind: Phase['kind'],
    endsOn: string,
    workouts: readonly Workout[]
  ) =>
    ({
      kind,
      startsOn: day(-60),
      endsOn,
      weeks: [{ workouts }],
    }) as unknown as Phase

  it('notices the longest long run reached once it is done, for a week', () => {
    const phases = [
      phase('build', day(10), [
        workout(day(-8), 100),
        workout(day(-2), 120),
        workout(day(5), 120),
      ]),
    ]
    const done = (completed: boolean) => [
      { day: day(-2), sport: 'running', completed },
    ]
    expect(kinds({ phases, done: done(true) })).toEqual([
      `milestone-reached longest-running:${day(-2)}`,
    ])
    expect(kinds({ phases, done: [] })).toEqual([])
    // Cut short, the run never reached its longest.
    expect(kinds({ phases, done: done(false) })).toEqual([])
  })

  it('notices a Phase completed for a week once its last Week had a Workout done, and never a Taper', () => {
    const done = [{ day: day(-3), sport: 'running', completed: false }]
    expect(kinds({ phases: [phase('base', day(-1), [])], done })).toEqual([
      `phase-completed base:${day(-1)}`,
    ])
    expect(kinds({ phases: [phase('base', day(-8), [])], done })).toEqual([])
    expect(kinds({ phases: [phase('base', day(-1), [])], done: [] })).toEqual(
      []
    )
    expect(kinds({ phases: [phase('taper', day(-1), [])], done })).toEqual([])
  })

  // A run `offset` days from today that covered 10 km in `seconds`, and 5 km in half that less a minute.
  const run = (
    id: string,
    offset: number,
    seconds: number,
    measured = true
  ) => ({
    activityId: id,
    sport: 'running',
    startedAt: `${day(offset)}T07:00:00Z`,
    day: day(offset),
    bestEfforts: measured
      ? [
          { meters: 5000, seconds: seconds / 2 - 60 },
          { meters: 10_000, seconds },
        ]
      : null,
    powerCurve: null,
    bestsHidden: false,
    hiddenEfforts: [] as number[],
  })

  it('notices a new best for a week, by the Activity, only against a year of its Sport all measured, never on a tie or for the first effort in a year', () => {
    const before = [run('october', -60, 2800), run('last-year', -370, 2600)]
    const noticed = noticeInsights(
      input({ bests: [...before, run('saturday', -2, 2770)] })
    )

    expect(noticed.map(({ kind, subject }) => `${kind} ${subject}`)).toEqual([
      'new-best saturday',
    ])
    expect(noticed[0]?.reason.params).toMatchObject({
      sport: 'running',
      measure: 10_000,
      value: 2770,
      was: 2800,
      wasOn: day(-60),
      bests: 2,
    })
    expect(kinds({ bests: [...before, run('tie', -2, 2800)] })).toEqual([])
    expect(kinds({ bests: [...before, run('long-ago', -7, 2770)] })).toEqual([])
    expect(kinds({ bests: [run('first', -2, 2770)] })).toEqual([])
    expect(
      kinds({
        bests: [
          ...before,
          run('unmeasured', -30, 0, false),
          run('s', -2, 2770),
        ],
      })
    ).toEqual([])
    // A run's Best Efforts kept on an Activity now a ride set no run best.
    expect(
      kinds({
        bests: [...before, { ...run('s', -2, 2770), sport: 'cycling' }],
      })
    ).toEqual([])
    // A ride not measured yet holds back no run.
    expect(
      kinds({
        bests: [
          ...before,
          { ...run('ride', -30, 0, false), sport: 'cycling' },
          run('s', -2, 2770),
        ],
      })
    ).toEqual(['new-best s'])
  })

  it('counts no effort past what any person has done, so the real best still holds', () => {
    const before = [run('october', -60, 2800)]
    // A 10 km in 24:10 beats the world record, while its 5 km of 11:05 does too.
    expect(kinds({ bests: [...before, run('glitch', -2, 1450)] })).toEqual([])
    expect(
      kinds({
        bests: [run('glitch', -30, 1450), ...before, run('s', -2, 2770)],
      })
    ).toEqual(['new-best s'])
    const ride = (id: string, offset: number, watts: number) => ({
      ...run(id, offset, 0, false),
      sport: 'cycling',
      powerCurve: [{ seconds: 5, watts }],
    })
    expect(
      kinds({ bests: [ride('august', -60, 1200), ride('spike', -2, 3100)] })
    ).toEqual([])
    // A sprinter's real breakthrough still counts.
    expect(
      kinds({ bests: [ride('august', -60, 1200), ride('sprint', -2, 1900)] })
    ).toEqual(['new-best sprint'])
  })

  it('counts nothing the Athlete hid, one effort or all of an Activity, so the next best takes over', () => {
    const before = [run('october', -60, 2800)]
    const hidden = { ...run('hidden', -30, 2700), bestsHidden: true }
    expect(
      kinds({
        bests: [...before, { ...run('s', -2, 2770), bestsHidden: true }],
      })
    ).toEqual([])
    expect(kinds({ bests: [...before, hidden, run('s', -2, 2770)] })).toEqual([
      'new-best s',
    ])
    // Its 10 km hidden, the 5 km it beat by 10 s is the best it names.
    const tenK = { ...run('s', -2, 2780), hiddenEfforts: [10_000] }
    expect(
      noticeInsights(input({ bests: [...before, tenK] })).map(
        (each) => each.reason.params
      )
    ).toMatchObject([{ measure: 5000, bests: 1 }])
  })
})
