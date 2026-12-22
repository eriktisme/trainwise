import { describe, expect, it } from 'vitest'

import {
  describeForecast,
  formatRange,
  reasonRows,
  reasonWords,
  rowLine,
  thresholdsHeldBefore,
} from './describe'
import type { ForecastRow } from './rows'

const at = (hours: number, minutes: number, seconds = 0) =>
  hours * 3600 + minutes * 60 + seconds

const range = (fastest: number, likely: number, slowest: number) => ({
  fastestSeconds: fastest,
  likelySeconds: likely,
  slowestSeconds: slowest,
})

const TODAY = '2026-12-10'

const HALF: ForecastRow = {
  goalEventId: '0193a1b2-0000-7000-8000-0000000000bb',
  day: TODAY,
  confidence: 'medium',
  today: range(at(1, 52), at(1, 55), at(1, 57)),
  onTheDay: range(at(1, 46), at(1, 52), at(1, 58)),
  targets: [
    {
      which: 'minimum',
      target: { kind: 'time', seconds: at(1, 55) },
      outlook: 'likely',
    },
    {
      which: 'stretch',
      target: { kind: 'time', seconds: at(1, 50) },
      outlook: 'possible',
    },
  ],
  factors: [],
  gaps: [],
  improvements: [],
  history: [],
  phase: null,
  judgement: null,
}

const givesWay = (taperWeeks: number, wanted: number, slowerBy: number) =>
  reasonWords({
    code: 'gives-way',
    params: { goalEvent: 'other', taperWeeks, wanted, slowerBy },
  })

const ends = (words: string) => words.replace(/ min$/, '').split(' to ')

const words = (code: string, params: Record<string, number | string> = {}) =>
  reasonWords({ code, params: { sport: 'cycling', ...params } })

describe('a Forecast in words', () => {
  it('never shows a short event as one time: its two ends and nearby Targets stay apart', () => {
    const five = {
      ...HALF,
      today: null,
      onTheDay: range(at(0, 19, 50), at(0, 20), at(0, 20, 10)),
      targets: [
        {
          which: 'minimum',
          target: { kind: 'time' as const, seconds: at(0, 20) },
          outlook: 'likely',
        },
        {
          which: 'stretch',
          target: { kind: 'time' as const, seconds: at(0, 19, 45) },
          outlook: 'possible',
        },
      ],
    }
    const shown = describeForecast(five, { today: TODAY })
    const [fastest, slowest] = ends(shown.range?.words ?? '')

    expect(fastest).not.toBe(slowest)
    expect(
      new Set(shown.targets.map(({ name }) => name.replace(/^\S+ /, ''))).size
    ).toBe(2)
    for (const minutes of [5, 20, 29, 45, 75, 140])
      for (const width of [0.4, 1, 30, 70]) {
        const [fast, slow] = ends(
          formatRange(
            range(at(0, minutes), at(0, minutes), at(0, minutes) + width)
          )
        )
        expect(fast, `${minutes} min, ${width} s wide`).not.toBe(slow)
      }
  })

  it('writes both ends of a range the same way, never "85 min to 1 h 35"', () => {
    const [fast, slow] = ends(
      formatRange(range(at(1, 25), at(1, 30), at(1, 35)))
    )

    expect(fast?.includes(' h ')).toBe(slow?.includes(' h '))
    expect(rowLine(HALF).spoken).toMatch(/likely/)
  })

  it('leaves the stretch Target out under race-week pain, in the rows, the line and what VoiceOver reads', () => {
    const calm = describeForecast(HALF, { today: TODAY })
    const hurt = describeForecast(HALF, { today: TODAY, underPain: true })

    expect(calm.targets).toHaveLength(2)
    expect(hurt.targets).toHaveLength(1)
    expect(hurt.range?.marks).toHaveLength(1)
    expect(hurt.line).not.toMatch(/stretch/i)
    expect(hurt.range?.label).not.toMatch(/stretch/i)
  })

  it('says what a ride rests on and what would help it, and which way a race moved it', () => {
    for (const [code, params] of [
      ['course', { meters: 100_000, climbingMeters: 1200 }],
      [
        'course',
        {
          meters: 100_000,
          courseType: 'hilly',
          leastMeters: 1000,
          mostMeters: 1900,
        },
      ],
      ['course-type-only', { courseType: 'hilly' }],
      ['add-climbing', {}],
      ['weight', { kilograms: 72.5 }],
      ['weight-unknown', {}],
      ['add-course', {}],
      ['set-weight', {}],
    ] as const)
      expect(words(code, params)).toBeDefined()
    expect(words('races', { races: 2, faster: 0.04 })).toMatch(/faster/)
    expect(words('races', { races: 1, faster: -0.03 })).toMatch(/slower/)
  })

  it('shows no range rather than a guess, and never says "will"', () => {
    const none = describeForecast(
      { ...HALF, today: null, onTheDay: null },
      { today: TODAY }
    )
    const some = describeForecast(HALF, { today: TODAY })

    expect(none.range).toBeUndefined()
    expect(some.range?.label).not.toMatch(/\bwill\b/)
  })

  it('never blames thin data for an event TrainWise cannot forecast at all', () => {
    const noRange = { ...HALF, today: null, onTheDay: null }
    const ultra = describeForecast(
      {
        ...noRange,
        gaps: [{ code: 'beyond-model', params: { mostMeters: 42_195 } }],
      },
      { today: TODAY }
    )
    const thin = describeForecast(
      { ...noRange, gaps: [{ code: 'no-recent-efforts', params: {} }] },
      { today: TODAY }
    )

    expect(ultra.range === undefined && ultra.outOfReach).toBe(true)
    expect(thin.range === undefined && thin.outOfReach).toBe(false)
  })

  it('tells a threshold pace cleared in Intervals.icu from one never set', () => {
    const noPace = {
      ...HALF,
      today: null,
      onTheDay: null,
      gaps: [{ code: 'no-threshold', params: { sport: 'running' } }],
    }
    const gapWith = (history: readonly { sport: string; measure: string }[]) =>
      describeForecast(noPace, {
        today: TODAY,
        heldBefore: thresholdsHeldBefore(history),
      }).reasons.gaps

    const never = gapWith([])
    // A threshold heart rate alone never gave the running Forecast a pace.
    expect(gapWith([{ sport: 'running', measure: 'heart rate' }])).toEqual(
      never
    )
    expect(gapWith([{ sport: 'running', measure: 'pace' }])).not.toEqual(never)
  })

  it('says why a row has no range when more training cannot give it one', () => {
    const noRange = { ...HALF, today: null, onTheDay: null }
    const ride = rowLine({
      ...noRange,
      gaps: [
        { code: 'beyond-model', params: { sport: 'cycling', mostHours: 6 } },
      ],
    })
    const thin = rowLine({
      ...noRange,
      gaps: [{ code: 'no-recent-efforts', params: {} }],
    })

    expect(ride.value).not.toBe(thin.value)
    expect(ride.ranged || thin.ranged).toBe(false)
  })

  it("counts a Forecast a day behind as the server's time zone, and two days behind as old", () => {
    expect(
      describeForecast({ ...HALF, day: '2026-12-09' }, { today: TODAY }).stale
    ).toBe(false)
    expect(
      describeForecast({ ...HALF, day: '2026-12-08' }, { today: TODAY }).stale
    ).toBe(true)
  })

  it('says what another goal event close by costs this one', () => {
    expect(givesWay(0, 1, 0.02)).toContain('2% slower')
    expect(givesWay(1, 3, 0.013)).toContain('1% slower')
  })
})

describe("a Forecast's reasons as rows", () => {
  it('leads with the number, bars a share, and keeps a reason with no number as its sentence', () => {
    const rows = reasonRows([
      { code: 'fitness', params: { today: 48, onTheDay: 62 } },
      { code: 'plan-followed', params: { done: 11, due: 12 } },
      {
        code: 'long-session-short',
        params: { sport: 'running', longestMinutes: 110, neededMinutes: 180 },
      },
      { code: 'course-unknown', params: {} },
    ])

    expect(rows.map(({ number }) => number)).toEqual([
      '48 → 62',
      '11 of 12',
      '1 h 50',
      undefined,
    ])
    expect(rows.map(({ bar }) => bar?.kind)).toEqual([
      undefined,
      'count',
      'share',
      undefined,
    ])
    expect(rows[3]?.words).toBe(
      reasonWords({ code: 'course-unknown', params: {} })
    )
  })
})
