import { describe, expect, it } from 'vitest'

import { type InsightInput, noticeInsights } from './insights'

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
      history: [{ weekOf: day(-28), onTheDay: range(3000) }],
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
})
