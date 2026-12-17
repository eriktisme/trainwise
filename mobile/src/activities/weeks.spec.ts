import { describe, expect, it } from 'vitest'

import { activityWeeks, ofSport, sportChoices } from './weeks'

// Thursday 17 December 2026.
const today = new Date(2026, 11, 17, 9)

const at = (day: number, hour: number, minutes: number) => ({
  startedAt: new Date(2026, 11, day, hour),
  durationSeconds: minutes * 60,
})

describe('All activities, by week', () => {
  it('groups Monday to Sunday, newest week first, each with its time trained', () => {
    const weeks = activityWeeks(
      [at(16, 7, 60), at(14, 6, 188), at(13, 21, 120), at(7, 7, 201)],
      today
    )
    expect(
      weeks.map(({ label, total, activities }) => [
        label,
        total,
        activities.length,
      ])
    ).toEqual([
      ['This week', '4 h 08', 2],
      ['7 to 13 December', '5 h 21', 2],
    ])
  })

  it('keeps each week newest first, as the Activities came', () => {
    const late = at(13, 21, 30)
    const early = at(7, 6, 30)
    expect(activityWeeks([late, early], today)[0]?.activities).toEqual([
      late,
      early,
    ])
  })
})

describe('the Sport filter', () => {
  const run = { sport: 'running' as const }
  const ride = { sport: 'cycling' as const }
  const gym = { sport: 'strength' as const }

  it('offers All, then each Sport the Athlete has, in a fixed order', () => {
    expect(sportChoices([gym, run, gym])).toEqual(['All', 'Run', 'Strength'])
  })

  it('offers nothing with only one Sport, as there is nothing to choose', () => {
    expect(sportChoices([run, run])).toEqual([])
  })

  it('keeps every Activity for All, or a Sport no longer there', () => {
    expect(ofSport([run, ride], 'Ride')).toEqual([ride])
    expect(ofSport([run, ride], 'Strength')).toEqual([run, ride])
  })
})
