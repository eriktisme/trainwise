import { describe, expect, it } from 'vitest'

import type { InsightRow } from './rows'
import { type InsightContext, insightView, ridingOn } from './view'

const TODAY = new Date(2026, 11, 14)

const context = (waiting: Partial<InsightContext> = {}): InsightContext => ({
  proposals: new Set(),
  thresholdProposals: new Set(),
  goalEventName: (id) => (id === 'g-1' ? 'Rotterdam Marathon' : undefined),
  today: TODAY,
  bestsShown: true,
  bestsActivities: [],
  ...waiting,
})

const row = (
  code: string,
  params: InsightRow['reason']['params'],
  suggests: InsightRow['suggests'] = null
): InsightRow => ({
  id: 'i-1',
  kind: 'any',
  reason: { code, params },
  suggests,
  raisedOn: '2026-12-14',
  win: false,
  notifies: true,
})

const mornings = (suggests: InsightRow['suggests'] = null) =>
  row(
    'low-mornings-in-a-row',
    { days: 3, since: '2026-12-12', easyOnly: 1 },
    suggests
  )

const WINS: readonly [string, InsightRow['reason']['params']][] = [
  [
    'threshold-raised',
    {
      sport: 'cycling',
      measure: 'power',
      from: 250,
      to: 262,
      on: '2026-12-14',
    },
  ],
  [
    'forecast-reaches-target',
    {
      goalEvent: 'g-1',
      which: 'minimum',
      targetSeconds: 12_600,
      likelySeconds: 12_540,
      wasSeconds: 12_700,
      weekOf: '2026-12-07',
    },
  ],
  [
    'forecast-range-narrower',
    {
      goalEvent: 'g-1',
      fastestSeconds: 12_300,
      slowestSeconds: 12_800,
      wasFastestSeconds: 12_100,
      wasSlowestSeconds: 13_000,
      weekOf: '2026-12-07',
    },
  ],
  [
    'longest-session-done',
    { sport: 'running', minutes: 150, on: '2026-12-13' },
  ],
  [
    'phase-ended',
    {
      phase: 'base',
      startsOn: '2026-10-05',
      endsOn: '2026-12-13',
      next: 'build',
    },
  ],
  [
    'best-set',
    {
      activity: 'a-1',
      sport: 'running',
      measure: 10_000,
      value: 2772,
      was: 2810,
      wasOn: '2026-10-18',
      on: '2026-12-13',
      bests: 1,
    },
  ],
]

describe('an Insight in words', () => {
  it('shows every kind of Win the server sends as good news with its numbers, rather than leaving it out', () => {
    for (const [code, params] of WINS) {
      const view = insightView({ ...row(code, params), win: true }, context())

      expect(view?.win, code).toBe(true)
      expect(view?.stats.length, code).toBeGreaterThan(0)
    }
  })

  it('leaves out a reason this build has no words for, rather than show it blank', () => {
    expect(insightView(row('newer-code', { days: 3 }), context())).toBe(
      undefined
    )
    expect(
      insightView(row('low-mornings-in-a-row', { days: 3 }), context())
    ).toBe(undefined)
  })

  it('opens the Proposal it suggests only while that waits, and says so once it is answered', () => {
    const suggests = { kind: 'proposal', id: 'p-1' }

    const waiting = insightView(
      mornings(suggests),
      context({ proposals: new Set(['p-1']) })
    )
    const answered = insightView(mornings(suggests), context())

    expect(waiting?.opens?.route).toBe('/proposal/p-1?from=Coach')
    expect(waiting?.gone).toBe(undefined)
    expect(answered?.opens).toBe(undefined)
    expect(answered?.gone).toBeDefined()
  })

  it('shows one suggesting a kind this build cannot open, such as a Scenario, without a link', () => {
    const view = insightView(
      mornings({ kind: 'scenario', id: 's-1' }),
      context()
    )

    expect(view?.opens).toBe(undefined)
    expect(view?.gone).toBe(undefined)
  })

  it('says a moved threshold pace in minutes a kilometre, and a drifting Goal Event by its name', () => {
    const pace = insightView(
      row('threshold-likely-moved', {
        sport: 'running',
        measure: 'pace',
        current: 1000 / 280,
        likely: 1000 / 272,
        confidence: 'high',
        days: 4,
      }),
      context()
    )
    const drifting = insightView(
      row('forecast-slower', {
        goalEvent: 'g-1',
        which: 'minimum',
        targetSeconds: 12_600,
        likelySeconds: 12_700,
        wasSeconds: 12_430,
        weekOf: '2026-11-16',
      }),
      context()
    )

    // Formats keep a number and its unit together with characters of their own, so only the words are matched.
    expect(pace?.stats[0]?.value).toMatch(/^4:40\W+km\s→\s4:32\W+km$/)
    expect(drifting?.title).toContain('Rotterdam Marathon')
    // At the largest text sizes a race time never breaks into "3" and "h 27".
    expect(drifting?.body).not.toMatch(/\d h \d/)
  })
})

const win = (code: string, params: InsightRow['reason']['params']) => ({
  ...row(code, params),
  win: true,
})

describe('a Win about a Forecast', () => {
  it("opens Progress's Forecasts, saying the bell was the way in", () => {
    for (const [code, params] of WINS.filter(([reason]) =>
      reason.startsWith('forecast-')
    ))
      expect(insightView(win(code, params), context())?.opens?.route).toBe(
        '/forecasts?from=bell'
      )
  })

  it('is no suggestion a Proposal rides on', () => {
    const [code, params] = WINS[1] ?? ['', {}]
    const view = insightView(win(code, params), context())

    expect(view === undefined ? [] : [...ridingOn([view]).keys()]).toEqual([])
  })
})

// The run that set it, and the 12 months before it, as the phone holds them.
const run = (id: string, day: string, seconds: number, hidden = false) => ({
  id,
  sport: 'running' as const,
  startedAt: new Date(`${day}T07:00:00`),
  bestEfforts: [{ meters: 10_000, seconds }],
  powerCurve: null,
  bestsHidden: hidden,
  hiddenEfforts: [] as number[],
})

describe('a Win about a new best', () => {
  const [, params] = WINS.find(([code]) => code === 'best-set') ?? ['', {}]

  it("opens Progress's Bests, saying the bell was the way in, only while Progress shows them", () => {
    expect(insightView(win('best-set', params), context())?.opens?.route).toBe(
      '/bests?from=bell'
    )
    expect(
      insightView(win('best-set', params), context({ bestsShown: false }))
        ?.opens
    ).toBe(undefined)
  })

  const set = run('a-1', '2026-12-13', 2772)

  it('is left out as soon as the athlete hides its Activity, or the one best it set, from Bests', () => {
    for (const hidden of [{ bestsHidden: true }, { hiddenEfforts: [10_000] }])
      expect(
        insightView(
          win('best-set', params),
          context({ bestsActivities: [{ ...set, ...hidden }] })
        )
      ).toBe(undefined)
  })

  it('names the next best it beat as soon as the athlete hides the one it named, or goes once it beat nothing', () => {
    const october = run('october', '2026-10-18', 2810, true)
    const september = run('september', '2026-09-01', 2790)
    const view = insightView(
      win('best-set', params),
      context({ bestsActivities: [september, october, set] })
    )

    expect(view?.stats.at(-1)?.value).toBe('46:30')
    expect(
      insightView(
        win('best-set', params),
        context({ bestsActivities: [october, set] })
      )
    ).toBe(undefined)
  })
})
