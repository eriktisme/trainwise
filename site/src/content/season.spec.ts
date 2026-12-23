import { describe, expect, it } from 'vitest'

import type { EntryMeta, Season } from './schema'
import {
  countdown,
  lastForecast,
  seasonProblems,
  seasonWeeks,
  weekDates,
} from './season'

const season: Season = {
  title: 'A made-up season',
  description: 'For the tests.',
  screenshot: 'screen.png',
  starts: '2026-08-31',
  phases: [
    { name: 'Base', weeks: 2 },
    { name: 'Time off', weeks: 1 },
    { name: 'Build', weeks: 3 },
  ],
  races: [{ key: 'lake', name: 'Lake Marathon', date: '2026-10-11' }],
}

const entry = (date: string, week: string, range: string): EntryMeta => ({
  title: `Published ${date}`,
  description: 'For the tests.',
  date,
  status: 'published',
  screenshot: 'screen.png',
  week,
  trained: '5 h',
  planned: '5 h',
  forecasts: { lake: { range, sure: 'Not very sure' } },
})

describe('the season', () => {
  it('puts a Sunday race in that week, not the next', () => {
    expect(seasonWeeks(season).map(({ race }) => race)).toEqual([
      ...Array.from({ length: 5 }),
      'Lake Marathon',
    ])
  })

  it('counts down to a race and stops once it is behind', () => {
    const on = (day: string) => countdown(day, '2026-10-11')
    expect(on('2026-08-31')).toBe('in 6 weeks')
    expect(on('2026-10-01')).toBe('in 10 days')
    expect(on('2026-10-10')).toBe('tomorrow')
    expect(on('2026-10-11')).toBe('today')
    expect(on('2026-10-12')).toBeUndefined()
  })

  it('names both months of a week that crosses into the next', () => {
    expect(weekDates('2026-09-07')).toBe('7 to 13 September')
    expect(weekDates('2026-09-28')).toBe('28 September to 4 October')
  })
})

describe("a race's Forecast", () => {
  it('stays the last one published before the race', () => {
    const entries = [
      entry('2026-10-12', '2026-10-05', 'after the race'),
      entry('2026-10-05', '2026-09-28', '3:31 to 3:49'),
      entry('2026-09-07', '2026-08-31', '3:36 to 4:02'),
    ]
    expect(lastForecast(season.races[0]!, entries)).toEqual({
      forecast: { range: '3:31 to 3:49', sure: 'Not very sure' },
      date: '2026-10-05',
    })
  })
})

describe('what stops a build', () => {
  it('is time off that has not passed, so nobody reads when the athlete is away', () => {
    expect(seasonProblems(season, [], '2026-09-20')).toEqual([
      'week 3 is time off that has not passed yet',
    ])
    expect(seasonProblems(season, [], '2026-09-21')).toEqual([])
  })

  it('is a result before its race, a race outside the season, or an entry that fits no week or race', () => {
    const [race] = season.races
    const result = { time: '3:42:10', note: 'Inside the range.' }
    expect(
      seasonProblems(
        {
          ...season,
          races: [
            { ...race!, result },
            { key: 'late', name: 'Late Ride', date: '2027-01-01' },
          ],
        },
        [
          {
            ...entry('2026-09-08', '2026-09-01', '3:36 to 4:02'),
            forecasts: { sea: { notYet: 'Too early.' } },
          },
        ],
        '2026-10-01'
      )
    ).toHaveLength(4)
  })
})
