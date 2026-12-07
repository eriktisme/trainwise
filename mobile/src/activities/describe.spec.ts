import { describe, expect, it } from 'vitest'

import { describeActivity } from './describe'

const today = new Date(2026, 11, 7)

describe('describeActivity', () => {
  it('gives the year of an Activity from another year', () => {
    expect(
      describeActivity(
        {
          name: 'Morning run',
          sport: 'running',
          startedAt: new Date(2025, 11, 31, 7, 30),
          durationSeconds: 1800,
          distanceMeters: null,
        },
        today
      )
    ).toBe('Run · Wed 31 Dec 2025 · 30 min')
  })

  it('names the sport and day, then the duration and distance', () => {
    expect(
      describeActivity(
        {
          name: 'Morning run',
          sport: 'running',
          startedAt: new Date(2026, 11, 5, 7, 30),
          durationSeconds: 5100,
          distanceMeters: 12_440,
        },
        today
      )
    ).toBe('Run · Sat 5 Dec · 1 h 25 · 12.4 km')
  })

  it('leaves out the distance of a session that has none', () => {
    expect(
      describeActivity(
        {
          name: 'Gym',
          sport: 'strength',
          startedAt: new Date(2026, 11, 6, 18, 0),
          durationSeconds: 2700,
          distanceMeters: null,
        },
        today
      )
    ).toBe('Strength · Sun 6 Dec · 45 min')
  })

  it('leaves out the Sport when the name already says it', () => {
    expect(
      describeActivity(
        {
          name: 'Strength',
          sport: 'strength',
          startedAt: new Date(2026, 11, 6, 18, 0),
          durationSeconds: 2700,
          distanceMeters: null,
        },
        today
      )
    ).toBe('Sun 6 Dec · 45 min')
  })
})
