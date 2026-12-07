import { describe, expect, it } from 'vitest'

import type { ActivityFacts } from '@/activities/detail'

import { lastActivityNote, lastActivityStats } from './last-activity'

// Wednesday 9 December 2026.
const today = new Date(2026, 11, 9, 20, 0)

const ride: ActivityFacts = {
  sport: 'cycling',
  startedAt: new Date(2026, 11, 8, 9, 0),
  durationSeconds: 11_100,
  distanceMeters: 82_400,
  trainingLoad: 142,
  averageHeartRate: 131.8,
  averagePower: 168.2,
}

describe("Home's last Activity", () => {
  it('shows its distance, time and load', () => {
    expect(lastActivityStats(ride)).toEqual([
      { label: 'Distance', value: '82.4 km' },
      { label: 'Time', value: '3 h 05' },
      { label: 'Load', value: '142' },
    ])
  })

  it('says when it was the hardest day of the week, then what the device measured', () => {
    const easy = { startedAt: new Date(2026, 11, 7, 7, 0), trainingLoad: 40 }
    expect(lastActivityNote(ride, [easy, ride], today)).toBe(
      'The hardest day this week. Average power 168 W, average heart rate 132 bpm.'
    )
  })

  it('does not repeat the load the card already shows, nor call the only day of the week the hardest', () => {
    expect(
      lastActivityNote(
        { ...ride, averagePower: null, averageHeartRate: null },
        [ride],
        today
      )
    ).toBeUndefined()
  })
})
