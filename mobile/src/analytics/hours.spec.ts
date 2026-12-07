import { describe, expect, it } from 'vitest'

import {
  describeHours,
  hoursChartLabel,
  hoursRows,
  type TimedActivity,
  weeklyHours,
  weekReadout,
} from './hours'

// Monday 7 December 2026, in the week that is the last one shown.
const today = new Date(2026, 11, 9, 20, 0)

const did = (
  sport: TimedActivity['sport'],
  day: number,
  minutes: number
): TimedActivity => ({
  sport,
  startedAt: new Date(2026, 11, day, 7, 0),
  durationSeconds: minutes * 60,
})

const activities = [
  did('running', 1, 60),
  did('cycling', 5, 120),
  did('strength', 6, 30),
  did('running', 7, 50),
  did('running', 9, 70),
  // Before the two weeks, so in none of them.
  did('cycling', 29 - 30, 300),
  // Planned for next week, after the last one shown.
  did('running', 15, 45),
]

describe('weeklyHours', () => {
  it('adds up each Sport in each week, Monday to Sunday, oldest first', () => {
    const weeks = weeklyHours(activities, 2, today)

    expect(weeks.map(({ start }) => start)).toEqual([
      new Date(2026, 10, 30),
      new Date(2026, 11, 7),
    ])
    expect(weeks[0]?.seconds).toEqual({
      running: 3600,
      cycling: 7200,
      strength: 1800,
      mobility: 0,
    })
    expect(weeks[1]?.total).toBe(120 * 60)
  })
})

describe('the hours chart summary', () => {
  const weeks = weeklyHours(activities, 2, today)

  it('gives the average week and the Sport that took the most', () => {
    expect(describeHours(weeks)).toBe(
      'An average of 2 h 45 a week over 2 weeks, most of it Run at 1 h 30.'
    )
  })

  it('gives VoiceOver the average week of every Sport trained', () => {
    expect(hoursChartLabel(weeks)).toBe(
      'Chart of hours each week by Sport over 2 weeks. A week on average: Run 1 h 30, Ride 1 h 00, Strength 15 min.'
    )
  })

  it('says so when there was no training', () => {
    expect(describeHours(weeklyHours([], 6, today))).toBe(
      'No training in these 6 weeks.'
    )
  })
})

describe('the hours table', () => {
  it('has a row a week, newest first, with every Sport and the total', () => {
    expect(hoursRows(weeklyHours(activities, 2, today), today)).toEqual([
      {
        week: 'Mon 7 Dec',
        sports: ['2 h 00', '0 min', '0 min', '0 min'],
        total: '2 h 00',
      },
      {
        week: 'Mon 30 Nov',
        sports: ['1 h 00', '2 h 00', '30 min', '0 min'],
        total: '3 h 30',
      },
    ])
  })
})

describe('the hours chart readout', () => {
  const weeks = weeklyHours(activities, 2, today)

  it('gives the week pressed by Sport and in all, and calls the last one this week', () => {
    const [last, current] = weeks
    expect(last && weekReadout(last, today)).toBe(
      'Week of Mon 30 Nov: Run 1 h 00 · Ride 2 h 00 · Strength 30 min · 3 h 30 in all'
    )
    expect(current && weekReadout(current, today)).toBe(
      'This week: Run 2 h 00 · 2 h 00 in all'
    )
  })
})

describe('weeklyHours across a clock change', () => {
  // Europe/Amsterdam, as the unit specs run, moves its clocks forward on Sunday 29 March 2026.
  it('keeps the Sunday after the change in its own week, and the Monday in the next', () => {
    const weeks = weeklyHours(
      [
        {
          sport: 'running',
          startedAt: new Date(2026, 2, 29, 23, 30),
          durationSeconds: 600,
        },
        {
          sport: 'running',
          startedAt: new Date(2026, 2, 30, 0, 30),
          durationSeconds: 1200,
        },
      ],
      2,
      new Date(2026, 2, 31)
    )

    expect(weeks.map(({ total }) => total)).toEqual([600, 1200])
  })
})
