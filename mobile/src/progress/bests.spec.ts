import { describe, expect, it } from 'vitest'

import {
  type BestsActivity,
  bestsLine,
  bestsOf,
  gainLine,
  hideableEfforts,
  latestNew,
  newBestsOf,
  powerCurveOf,
} from './bests'

const NOW = new Date(2026, 11, 17, 12)
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000)

const run = (
  id: string,
  days: number,
  efforts: Record<number, number>
): BestsActivity => ({
  id,
  sport: 'running',
  startedAt: daysAgo(days),
  bestEfforts: Object.entries(efforts).map(([meters, seconds]) => ({
    meters: Number(meters),
    seconds,
  })),
  powerCurve: null,
  bestsHidden: false,
  hiddenEfforts: [] as number[],
})

const ride = (
  id: string,
  days: number,
  curve: Record<number, number>
): BestsActivity => ({
  id,
  sport: 'cycling',
  startedAt: daysAgo(days),
  bestEfforts: null,
  powerCurve: Object.entries(curve).map(([seconds, watts]) => ({
    seconds: Number(seconds),
    watts,
  })),
  bestsHidden: false,
  hiddenEfforts: [] as number[],
})

const tenK = (bests: ReturnType<typeof bestsOf>) =>
  bests.find(({ measure }) => measure === 10000)

describe("a run's bests", () => {
  it('count the fastest of the last 12 months, and read "Not yet" for a distance no run covered', () => {
    const bests = bestsOf(
      [
        run('old', 400, { 10000: 2600 }),
        run('october', 60, { 10000: 2810 }),
        run('easy', 20, { 10000: 3100 }),
      ],
      'run',
      NOW
    )

    expect(tenK(bests)?.effort?.activityId).toBe('october')
    expect(bests.find(({ measure }) => measure === 42195)?.effort).toBe(
      undefined
    )
  })

  it('mark one new when it beat the best of the 12 months before it, in the last four weeks', () => {
    const bests = bestsOf(
      [
        run('october', 60, { 10000: 2810 }),
        run('half', 3, { 5000: 1380, 10000: 2772, 21097.5: 6090 }),
      ],
      'run',
      NOW
    )
    const fresh = latestNew(bests)

    expect(tenK(bests)?.isNew).toBe(true)
    expect(fresh?.measure).toBe(10000)
    expect(fresh === undefined ? '' : gainLine(fresh, NOW)).toBe(
      '38 s faster than your best from October'
    )
    expect(bestsLine(bests)).toBe('New: 10 km in 46:12')
  })

  it('count one set this morning, when today is read as its midnight', () => {
    const midnight = new Date(2026, 11, 17)
    const bests = bestsOf(
      [
        run('october', 60, { 10000: 2810 }),
        {
          ...run('morning', 0, { 10000: 2772 }),
          startedAt: new Date(2026, 11, 17, 7),
        },
      ],
      'run',
      midnight
    )

    expect(tenK(bests)).toMatchObject({
      effort: { activityId: 'morning' },
      isNew: true,
    })
  })

  it('never mark one new while a run of the year before it is not measured yet, though a run measured with none counts', () => {
    const unmeasured = { ...run('waiting', 30, {}), bestEfforts: null }
    const walk = run('walk', 30, {})
    const year = [
      run('october', 60, { 10000: 2810 }),
      run('half', 3, { 10000: 2772 }),
    ]

    expect(tenK(bestsOf([...year, unmeasured], 'run', NOW))?.isNew).toBe(false)
    expect(tenK(bestsOf([...year, walk], 'run', NOW))?.isNew).toBe(true)
  })

  it('never mark the first one, nor one set more than four weeks ago', () => {
    const first = bestsOf([run('only', 3, { 5000: 1380 })], 'run', NOW)
    const older = bestsOf(
      [run('october', 90, { 10000: 2810 }), run('nov', 40, { 10000: 2772 })],
      'run',
      NOW
    )

    expect(first.some(({ isNew }) => isNew)).toBe(false)
    expect(tenK(older)?.isNew).toBe(false)
    expect(bestsLine(older)).toBe('10 km in 46:12')
  })
})

describe('the bests an Activity set', () => {
  it("leave out a run's Best Efforts kept on an Activity now a ride, as the server's Win does", () => {
    const year = [run('october', 60, { 10000: 2810 })]
    const nowRide = {
      ...run('was-run', 3, { 10000: 2772 }),
      sport: 'cycling' as const,
    }

    expect(newBestsOf([...year, nowRide], 'was-run', NOW)).toEqual([])
    expect(tenK(bestsOf([...year, nowRide], 'run', NOW))?.effort).toMatchObject(
      { activityId: 'october' }
    )
  })

  it('include an effort inside a longer run, and leave out one that beat nothing', () => {
    const activities = [
      run('october', 60, { 5000: 1300, 10000: 2810 }),
      run('half', 3, { 5000: 1380, 10000: 2772, 21097.5: 6090 }),
    ]

    expect(
      newBestsOf(activities, 'half', NOW).map(({ measure }) => measure)
    ).toEqual([10000])
  })

  it('show only while still new, as on the Bests screen', () => {
    const activities = [
      run('august', 120, { 10000: 2810 }),
      run('september', 90, { 10000: 2772 }),
    ]

    expect(newBestsOf(activities, 'september', NOW)).toEqual([])
  })
})

describe("a ride's bests", () => {
  it('count the most power as the best, and draw last year apart from this one', () => {
    const activities = [
      ride('last-year', 500, { 1200: 300 }),
      ride('spring', 200, { 1200: 270, 300: 320 }),
      ride('strong', 5, { 1200: 285 }),
    ]
    const bests = bestsOf(activities, 'ride', NOW)

    expect(bests.find(({ measure }) => measure === 1200)?.isNew).toBe(true)
    expect(bestsLine(bests)).toBe('New: 20 min at 285 W')
    expect(powerCurveOf(activities, NOW, 1)).toEqual([
      { seconds: 1200, watts: 300 },
    ])
  })
})

describe('a false best', () => {
  it('past what any person has done never counts, so the real best holds and a real breakthrough still does', () => {
    const glitch = run('glitch', 3, { 5000: 690, 10000: 1450 })
    const year = [run('october', 60, { 10000: 2810 })]
    const spike = ride('spike', 3, { 5: 3100 })

    expect(tenK(bestsOf([...year, glitch], 'run', NOW))?.effort).toMatchObject({
      activityId: 'october',
    })
    expect(
      newBestsOf(
        [glitch, ...year, run('real', 2, { 10000: 2772 })],
        'real',
        NOW
      )
    ).toHaveLength(1)
    expect(powerCurveOf([spike, ride('sprint', 9, { 5: 1900 })], NOW)).toEqual([
      { seconds: 5, watts: 1900 },
    ])
  })

  it('the athlete hid counts nowhere, one effort or all of an Activity, so the next best takes over, and comes back once shown', () => {
    const glitch = run('glitch', 3, { 5000: 1200, 10000: 2500 })
    const year = [run('october', 60, { 10000: 2810 })]
    const hidden = { ...glitch, bestsHidden: true }
    const tenKHidden = { ...glitch, hiddenEfforts: [10000] }

    for (const each of [hidden, tenKHidden])
      expect(tenK(bestsOf([...year, each], 'run', NOW))?.effort).toMatchObject({
        activityId: 'october',
      })
    expect(newBestsOf([...year, hidden], 'glitch', NOW)).toEqual([])
    expect(tenK(bestsOf([...year, glitch], 'run', NOW))?.isNew).toBe(true)
    // Its 5 km still holds the best, and its 10 km waits to be shown again.
    expect(hideableEfforts([...year, tenKHidden], 'glitch', NOW)).toEqual([
      { sport: 'run', measure: 5000, value: 1200, hidden: false },
      { sport: 'run', measure: 10000, value: 2500, hidden: true },
    ])
  })
})
