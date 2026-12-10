import { describe, expect, it } from 'vitest'

import {
  describeForecast,
  historyRows,
  historySummary,
  reasonsInWords,
  rowLine,
  sureOf,
  targetsLine,
  timeAxis,
} from './describe'
import type { ForecastRow } from './rows'

const at = (hours: number, minutes: number) => hours * 3600 + minutes * 60

const range = (fastest: number, likely: number, slowest: number) => ({
  fastestSeconds: fastest,
  likelySeconds: likely,
  slowestSeconds: slowest,
})

const HALF: ForecastRow = {
  goalEventId: '0193a1b2-0000-7000-8000-0000000000bb',
  day: '2026-12-10',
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
  factors: [{ code: 'recent-efforts', params: { sport: 'running', days: 5 } }],
  gaps: [{ code: 'threshold-old', params: { sport: 'running', days: 104 } }],
  improvements: [{ code: 'refresh-threshold', params: { sport: 'running' } }],
  history: [
    {
      weekOf: '2026-11-30',
      day: '2026-12-06',
      confidence: 'low',
      today: null,
      onTheDay: range(at(1, 47), at(1, 54), at(2, 1)),
    },
    {
      weekOf: '2026-12-07',
      day: '2026-12-10',
      confidence: 'medium',
      today: null,
      onTheDay: range(at(1, 46), at(1, 52), at(1, 58)),
    },
  ],
}

describe('a Forecast in words', () => {
  it('always gives a range, its likely middle as "most likely about", and how sure in a word', () => {
    const { range: shown, sure } = describeForecast(HALF)

    expect(shown?.words).toBe('1:46 to 1:58')
    expect(shown?.likely).toBe('Most likely about 1:52')
    expect(sure).toBe('medium')
    expect(rowLine({ ...HALF, onTheDay: range(2880, 3120, 3360) }).value).toBe(
      '48 to 56 min'
    )
  })

  it('reads every range and Target aloud, and never says "will"', () => {
    const label = describeForecast(HALF).range?.label ?? ''

    expect(label).toContain(
      'On the day, likely between 1 hour 46 minutes and 1 hour 58 minutes, most likely about 1 hour 52 minutes.'
    )
    expect(label).toContain('Target 1 hour 55 minutes: likely.')
    expect(label).toContain('Stretch 1 hour 50 minutes: possible.')
    expect(label).not.toMatch(/\bwill\b/)
    expect(targetsLine(HALF.targets)).toBe(
      'Your 1:55 target is likely; your 1:50 stretch is possible.'
    )
  })

  it('shows no range rather than a guess when the engine has nothing to go on', () => {
    const none = describeForecast({
      ...HALF,
      today: null,
      onTheDay: null,
      targets: [],
    })

    expect(none.range).toBeUndefined()
    expect(rowLine({ ...HALF, onTheDay: null }).value).toBe('No range yet')
    expect(rowLine(undefined)).toEqual({
      value: 'No forecast yet',
      sure: undefined,
    })
  })

  it('counts a confidence word it does not know as the least sure, and skips a reason or outlook it cannot word', () => {
    expect(sureOf('very-high')).toBe('low')
    expect(
      reasonsInWords([
        { code: 'no-power', params: { sport: 'cycling', rides: 4 } },
        { code: 'a-later-code', params: {} },
      ])
    ).toEqual(['4 of your rides in the last 6 weeks had no power'])
    expect(
      describeForecast({
        ...HALF,
        targets: [{ ...HALF.targets[0]!, outlook: 'almost-certain' }],
      }).targets
    ).toEqual([])
  })

  it('draws an axis that holds every range and Target, on round minutes', () => {
    const axis = timeAxis([at(1, 46), at(1, 58), at(1, 50), at(1, 55)])

    expect(axis.lo).toBeLessThanOrEqual(at(1, 46))
    expect(axis.hi).toBeGreaterThanOrEqual(at(1, 58))
    expect(axis.ticks.every((tick) => tick % 60 === 0)).toBe(true)
    expect(axis.ticks.length).toBeLessThanOrEqual(5)
  })

  it('tells how the likely time on the day moved, newest week first in the table', () => {
    expect(historySummary(HALF.history)).toBe(
      'Your likely time on the day came down 2 minutes over 2 weeks.'
    )
    expect(historyRows(HALF.history).map((row) => row.label)).toEqual([
      'Week of 7 Dec',
      'Week of 30 Nov',
    ])
    expect(historySummary(HALF.history.slice(1))).toBeUndefined()
  })
})
