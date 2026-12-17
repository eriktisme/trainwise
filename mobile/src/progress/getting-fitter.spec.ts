import { describe, expect, it } from 'vitest'

import {
  easyPaceSign,
  forecastSign,
  gettingFitterLine,
  type MeasuredRun,
  thresholdFact,
  thresholdSign,
} from './getting-fitter'

const today = '2026-12-17'

// A pace kept as Intervals.icu keeps it, in metres per second, from seconds a kilometre.
const pace = (seconds: number, setAt: string) => ({
  sport: 'running' as const,
  measure: 'pace',
  value: 1000 / seconds,
  setAt: new Date(setAt),
})

const approval = (seconds: number, approvedAt: string) => ({
  sport: 'running' as const,
  measure: 'pace',
  proposed: 1000 / seconds,
  approvedAt: new Date(approvedAt),
})

const history = [
  pace(278, '2026-05-10T08:00:00Z'),
  pace(275, '2026-10-12T08:00:00Z'),
  pace(272, '2026-11-20T08:00:00Z'),
]

describe('the Threshold sign', () => {
  it('reads the Threshold at the end of each month and counts the moves the athlete approved', () => {
    const sign = thresholdSign({
      sport: 'running',
      history,
      approvals: [
        approval(275, '2026-10-10T08:00:00Z'),
        approval(272, '2026-11-18T08:00:00Z'),
      ],
      today,
    })
    expect(sign?.change).toBe('4:38 → 4:32 /⁠km')
    expect(sign?.caption).toBe('Moved twice, both approved by you')
    expect(sign?.improved).toBe(true)
    expect(sign?.points.map(({ value }) => value)).toEqual([
      278, 278, 278, 278, 278, 275, 272, 272,
    ])
  })

  it('counts an approval once, for a move made after it', () => {
    const moved = [
      pace(278, '2026-01-10T08:00:00Z'),
      pace(272, '2026-03-10T08:00:00Z'),
      pace(275, '2026-07-10T08:00:00Z'),
      pace(272, '2026-11-20T08:00:00Z'),
    ]
    const caption = (steps: typeof moved, approvedAt: string) =>
      thresholdSign({
        sport: 'running',
        history: steps,
        approvals: [approval(272, approvedAt)],
        today,
      })?.caption
    // Approved in October and not yet set: March's move to 4:32 came before it.
    expect(caption(moved.slice(0, 3), '2026-10-30T08:00:00Z')).toBe(
      'Moved twice'
    )
    // Approved in February: it accounts for March's move, not November's too.
    expect(caption(moved, '2026-02-20T08:00:00Z')).toBe(
      'Moved 3 times, 1 approved by you'
    )
    // A change too small to show is no move.
    expect(
      caption(
        [moved[0], pace(278.2, '2026-06-10T08:00:00Z')].flatMap(
          (step) => step ?? []
        ),
        '2026-02-20T08:00:00Z'
      )
    ).toBe('Unchanged since January')
  })

  it('tells a lower power plainly, never as an improvement', () => {
    const sign = thresholdSign({
      sport: 'cycling',
      history: [
        {
          ...pace(1, '2026-09-01T08:00:00Z'),
          sport: 'cycling',
          measure: 'power',
          value: 290,
        },
        {
          ...pace(1, '2026-11-01T08:00:00Z'),
          sport: 'cycling',
          measure: 'power',
          value: 280,
        },
      ],
      approvals: [],
      today,
    })
    expect(sign).toMatchObject({
      change: '290 → 280 W',
      improved: false,
      caption: 'Lower than in September',
    })
  })

  it('stays hidden with only this month of history', () => {
    expect(
      thresholdSign({
        sport: 'running',
        history: [pace(272, '2026-12-02T08:00:00Z')],
        approvals: [],
        today,
      })
    ).toBeUndefined()
  })

  it('names a faster Threshold this month in the headline, and nothing when it held', () => {
    expect(thresholdFact('running', history, '2026-11-25')).toBe(
      'Threshold pace to 4:32 /⁠km'
    )
    expect(thresholdFact('running', history, today)).toBeUndefined()
  })
})

const week = (weekOf: string, likely: number) => ({
  weekOf,
  day: weekOf,
  confidence: 'medium',
  today: null,
  onTheDay: {
    fastestSeconds: likely - 240,
    likelySeconds: likely,
    slowestSeconds: likely + 240,
  },
})

const aimed = {
  name: 'Rotterdam Marathon',
  minimumTargetSeconds: 12_900,
  stretchTargetSeconds: 12_600,
}

describe('the Forecast sign', () => {
  it('takes each month’s last week and says since when it is inside the aim', () => {
    const sign = forecastSign({
      event: aimed,
      history: [
        week('2026-10-05', 13_400),
        week('2026-10-26', 13_260),
        week('2026-11-09', 12_960),
        week('2026-11-30', 12_840),
        week('2026-12-14', 12_660),
      ],
      today,
    })
    expect(sign?.points.map(({ value }) => value)).toEqual([
      13_260, 12_840, 12_660,
    ])
    expect(sign?.change).toBe('3 h 41 → 3 h 31')
    expect(sign?.caption).toBe('Inside your aim since November')
    expect(gettingFitterLine(sign === undefined ? [] : [sign])).toBe(
      'Forecast about 3 h 31, inside your aim'
    )
  })

  it('tells a slower Forecast plainly', () => {
    const sign = forecastSign({
      event: aimed,
      history: [week('2026-10-26', 13_000), week('2026-12-14', 13_600)],
      today,
    })
    expect(sign).toMatchObject({
      improved: false,
      caption: 'Slower than in October',
    })
  })
})

const ZONES = [
  { name: 'Z1', upTo: 130 },
  { name: 'Z2', upTo: 145 },
  { name: null, upTo: null },
]

const run = (
  startedAt: string,
  secondsPerKm: number,
  more: Partial<MeasuredRun> = {}
): MeasuredRun => ({
  sport: 'running',
  startedAt: new Date(startedAt),
  averageHeartRate: 140,
  workoutId: null,
  paceByHeartRate: [
    { bpm: 145, seconds: 1200, metersPerSecond: 1000 / secondsPerKm },
  ],
  ...more,
})

describe('the easy pace sign', () => {
  it('reads easy runs only, at the top of Zone 2', () => {
    const sign = easyPaceSign({
      runs: [
        run('2026-10-04T08:00:00Z', 384),
        run('2026-12-06T08:00:00Z', 362),
        // A hard Workout, and a run with no Workout above Zone 2, would make December look faster.
        run('2026-12-09T08:00:00Z', 300, { workoutId: 'hard' }),
        run('2026-12-11T08:00:00Z', 300, { averageHeartRate: 158 }),
        // Matched to a Workout of an older Version the phone no longer holds, such as intervals with jog recoveries.
        run('2026-12-12T08:00:00Z', 300, { workoutId: 'older' }),
        run('2026-12-13T08:00:00Z', 362, { workoutId: 'long' }),
      ],
      kinds: new Map([
        ['hard', 'hard'],
        ['long', 'long'],
      ]),
      zones: ZONES,
      today,
    })
    expect(sign).toMatchObject({
      title: 'Easy pace at 145 bpm',
      change: '6:24 → 6:02 /⁠km',
      improved: true,
    })
  })

  it('gives no month a point from a few minutes at the heart rate', () => {
    const brief = run('2026-10-04T08:00:00Z', 384)
    expect(
      easyPaceSign({
        runs: [
          {
            ...brief,
            paceByHeartRate: [
              { bpm: 145, seconds: 300, metersPerSecond: 1000 / 384 },
            ],
          },
          run('2026-12-06T08:00:00Z', 362),
        ],
        kinds: new Map(),
        zones: ZONES,
        today,
      })
    ).toBeUndefined()
  })
})
