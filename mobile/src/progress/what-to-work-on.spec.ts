import type { ForecastReason } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import {
  FAR_MARATHON,
  HALF_MARATHON,
  NOTHING_TO_GO_ON,
  RIDE_NO_POWER,
  THIN_TEN_K,
} from '@/forecast/fixtures'

import { limiterFirst, whatToWorkOnLine, workOnOf } from './what-to-work-on'

const TODAY = '2026-12-19'

describe('What to work on', () => {
  it('names the soonest judged Goal Event’s Limiter on the Progress row', () => {
    const events = [
      { id: 'ride', name: 'Ronde', date: '2027-06-01' },
      { id: 'half', name: 'Utrecht Half', date: '2027-03-14' },
      { id: 'gone', name: 'Last year', date: '2026-10-01' },
    ]
    const forecasts = new Map([
      ['ride', RIDE_NO_POWER],
      ['half', HALF_MARATHON],
      ['gone', THIN_TEN_K],
    ])

    expect(whatToWorkOnLine(events, forecasts, TODAY)).toBe(
      'Utrecht Half: your long run'
    )
    expect(
      whatToWorkOnLine(events, new Map([['half', FAR_MARATHON]]), TODAY)
    ).toBeUndefined()
  })

  it('shows only the Strong Point when nothing holds the Goal Event back', () => {
    const work = workOnOf({ ...HALF_MARATHON.judgement!, limiter: null })

    expect(work).toMatchObject({ kind: 'judged', limiter: undefined })
    expect(work?.kind === 'judged' && work.strongPoint?.title).toBeTruthy()
  })

  it('skips a Limiter this build has no words for, rather than guessing', () => {
    const work = workOnOf({
      ...HALF_MARATHON.judgement!,
      limiter: { code: 'sleep', params: {} },
    })

    expect(work).toMatchObject({ kind: 'judged', limiter: undefined })
  })

  it('says what judging waits for and how far along it is', () => {
    const waiting = workOnOf(THIN_TEN_K.judgement)
    const nothing = workOnOf(NOTHING_TO_GO_ON.judgement)

    expect(waiting).toEqual({
      kind: 'waiting',
      words:
        'Judged once 3 weeks of your plan are behind you and a long run has heart rate. 1 week so far.',
    })
    expect(nothing?.kind === 'waiting' && nothing.words).toContain(
      'it has a forecast range'
    )
  })

  it('puts the Limiter first in Holding it back, once', () => {
    const work = workOnOf(HALF_MARATHON.judgement)
    const limiter = work?.kind === 'judged' ? work.limiter?.body : undefined
    const gaps: ForecastReason[] = [
      { code: 'threshold-old', params: { sport: 'running', days: 104 } },
      {
        code: 'long-session-short',
        params: { sport: 'running', longestMinutes: 95, neededMinutes: 115 },
      },
    ]

    expect(
      limiterFirst(gaps, HALF_MARATHON.judgement).map(({ words }) => words)
    ).toEqual([limiter, 'since your threshold pace was set'])
  })
})
