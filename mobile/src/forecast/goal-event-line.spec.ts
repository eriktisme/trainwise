import type { PhaseForecast } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { HALF_MARATHON } from './fixtures'
import { goalEventLine, type GoalEventLineFacts } from './goal-event-line'
import type { ForecastState } from './rows'

const at = (hours: number, minutes: number) => hours * 3600 + minutes * 60

const TODAY = '2026-12-10'
const HALF = { id: 'half', name: 'City Half Marathon', date: '2027-03-14' }
const TEN_K = { id: 'ten-k', name: 'Park 10K', date: '2027-01-17' }

const PHASES = [
  { startsOn: '2026-09-07', endsOn: '2026-11-01' },
  { startsOn: '2026-11-02', endsOn: '2027-01-24' },
]

const phase = (overrides: Partial<PhaseForecast> = {}): PhaseForecast => ({
  kind: 'build',
  startsOn: '2026-11-02',
  anchor: true,
  since: null,
  today: 'improved',
  onTheDay: 'improved',
  ...overrides,
})

const forecastOf = (
  goalEventId: string,
  overrides: Partial<PhaseForecast> | null = {}
): ForecastState => ({
  ...HALF_MARATHON,
  goalEventId,
  today: {
    fastestSeconds: at(1, 41),
    likelySeconds: at(1, 43),
    slowestSeconds: at(1, 45),
  },
  phase: overrides === null ? null : phase(overrides),
})

const facts = (
  forecasts: readonly (readonly [string, ForecastState])[],
  goalEvents = [TEN_K, HALF]
): GoalEventLineFacts => ({
  goalEvents,
  forecasts: new Map(forecasts),
  phases: PHASES,
  today: TODAY,
})

const purpose = (goalEvent?: string) => ({
  code: 'purpose',
  params: {
    phase: 'build',
    week: 6,
    weeks: 12,
    ...(goalEvent === undefined ? {} : { goalEvent }),
  },
})

const workout = (goalEvent?: string, date = TODAY) => ({
  date,
  reasons: [purpose(goalEvent)],
})

describe('goalEventLine', () => {
  it('names the Goal Event and says the Phase moved its range faster, every time in words for VoiceOver', () => {
    const line = goalEventLine(
      workout('half'),
      facts([['half', forecastOf('half')]])
    )
    expect(line).toEqual({
      goalEventId: 'half',
      tone: 'improved',
      lead: 'For City Half Marathon.',
      change:
        'This Build Phase moved your range today faster, to 1 h 41 to 1 h 45.',
      spoken:
        'For City Half Marathon. This Build Phase moved your range today faster, to 1 hour 41 minutes to 1 hour 45 minutes.',
    })
  })

  it('says plainly when the range held or slipped', () => {
    const held = goalEventLine(
      workout('half'),
      facts([['half', forecastOf('half', { today: 'held' })]])
    )
    expect(held?.change).toMatch(
      /^This Build Phase has held your range today at 1/
    )
    const slipped = goalEventLine(
      workout('half'),
      facts([['half', forecastOf('half', { kind: 'peak', today: 'slipped' })]])
    )
    expect(slipped?.tone).toBe('slipped')
    expect(slipped?.change).toMatch(
      /^Your range today slipped this Peak Phase, to 1/
    )
  })

  it('goes by the Goal Event the purpose names, else the Phase’s Anchor', () => {
    const both = facts([
      ['ten-k', forecastOf('ten-k', { anchor: false, today: 'held' })],
      ['half', forecastOf('half')],
    ])
    expect(goalEventLine(workout('ten-k'), both)?.lead).toBe('For Park 10K.')
    expect(goalEventLine(workout(), both)?.lead).toBe('For City Half Marathon.')
  })

  it('says nothing without a Goal Event ahead, a range at both ends, or a Forecast that is current', () => {
    const passed = { ...HALF, date: '2026-12-01' }
    expect(
      goalEventLine(
        workout('half'),
        facts([['half', forecastOf('half')]], [passed])
      )
    ).toBeUndefined()
    expect(
      goalEventLine(
        workout('half'),
        facts([['half', forecastOf('half', null)]])
      )
    ).toBeUndefined()
    expect(
      goalEventLine(
        workout('half'),
        facts([['half', forecastOf('half', { today: null })]])
      )
    ).toBeUndefined()
    expect(
      goalEventLine(workout('half'), facts([['half', 'changed']]))
    ).toBeUndefined()
  })

  it('says nothing on a Workout outside the Phase the Forecast speaks of', () => {
    expect(
      goalEventLine(
        workout('half', '2027-02-01'),
        facts([['half', forecastOf('half')]])
      )
    ).toBeUndefined()
  })
})
