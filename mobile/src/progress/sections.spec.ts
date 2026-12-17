import { describe, expect, it } from 'vitest'

import { HALF_MARATHON } from '@/forecast/fixtures'

import {
  fitnessLine,
  forecastsLine,
  type Section,
  shownSections,
} from './sections'

const row = (section: Section) => ({ section, line: 'A number' })
const allOn = () => true

describe('the rows Progress lists', () => {
  it('keep the fixed order, whatever order the sections come in', () => {
    const shown = shownSections(
      [row('fitness-and-fatigue'), row('easy-and-hard'), row('forecasts')],
      allOn
    )

    expect(shown.map(({ section }) => section)).toEqual([
      'forecasts',
      'easy-and-hard',
      'fitness-and-fatigue',
    ])
  })

  it('leave out a section with no data', () => {
    const shown = shownSections([undefined, row('fitness-and-fatigue')], allOn)

    expect(shown.map(({ section }) => section)).toEqual(['fitness-and-fatigue'])
  })

  it('leave out a new section until its flag is on', () => {
    const rows = [row('bests'), row('forecasts')]

    expect(shownSections(rows, () => false)).toEqual([row('forecasts')])
    expect(shownSections(rows, (flag) => flag === 'progress-bests')).toEqual([
      row('forecasts'),
      row('bests'),
    ])
  })
})

const today = '2026-12-17'

describe("the Forecasts row's line", () => {
  it('reads the next Goal Event, about its likely time and how its Target looks', () => {
    const events = [
      { id: 'later', date: '2027-04-01' },
      { id: 'next', date: '2027-03-01' },
      { id: 'passed', date: '2026-11-01' },
    ]
    const forecasts = new Map([['next', HALF_MARATHON]])

    expect(forecastsLine(events, forecasts, today)).toBe(
      'Forecast about 1 h 52, Target likely'
    )
  })

  it('says why there is no range rather than hiding the Goal Event', () => {
    expect(
      forecastsLine([{ id: 'next', date: '2027-03-01' }], new Map(), today)
    ).toBe('No forecast yet')
  })

  it('is none with no Goal Event ahead', () => {
    expect(
      forecastsLine([{ id: 'passed', date: '2026-11-01' }], new Map(), today)
    ).toBeUndefined()
  })
})

const day = (fitness: number, fatigue: number) => ({
  day: new Date(2026, 11, 17),
  fitness,
  fatigue,
  form: fitness - fatigue,
})

describe("the Fitness and fatigue row's line", () => {
  it("reads today's Form and what it means", () => {
    expect(fitnessLine([day(40, 30), day(50, 63)])).toBe('Form −13, building')
  })

  it('is none before the first Activity', () => {
    expect(fitnessLine([])).toBeUndefined()
  })
})
