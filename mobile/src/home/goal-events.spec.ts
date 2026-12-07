import { describe, expect, it } from 'vitest'

import { untilDay, upcomingGoalEvents } from './goal-events'

const today = new Date(2026, 11, 7, 20, 0)

const event = (
  name: string,
  date: string,
  priority: 'A' | 'B' | 'C' = 'A'
) => ({
  id: name,
  name,
  date,
  priority,
})

describe("Home's Goal events", () => {
  it('lists the ones still ahead, soonest first, three at most, with how far off each is', () => {
    expect(
      upcomingGoalEvents(
        [
          event('Last year', '2026-12-06'),
          event('Club 10K', '2026-12-07', 'C'),
          event('Spring marathon', '2027-03-01'),
          event('Gran fondo', '2027-03-15', 'B'),
          event('Autumn half', '2027-10-04'),
        ],
        today
      )
    ).toEqual([
      { id: 'Club 10K', name: 'Club 10K', priority: 'C', when: 'today' },
      {
        id: 'Spring marathon',
        name: 'Spring marathon',
        priority: 'A',
        when: 'in 12 weeks',
      },
      {
        id: 'Gran fondo',
        name: 'Gran fondo',
        priority: 'B',
        when: 'in 14 weeks',
      },
    ])
  })

  it('says how far off a day is in the unit that reads best', () => {
    expect(untilDay(new Date(2026, 11, 8), today)).toBe('tomorrow')
    expect(untilDay(new Date(2026, 11, 16), today)).toBe('in 9 days')
    expect(untilDay(new Date(2028, 1, 7), today)).toBe('in 14 months')
  })
})
