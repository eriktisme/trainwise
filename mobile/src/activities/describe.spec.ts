import { describe, expect, it } from 'vitest'

import { describeActivity } from './describe'

describe('describeActivity', () => {
  it('names the sport and day, then the duration and distance', () => {
    expect(
      describeActivity({
        name: 'Morning run',
        sport: 'running',
        startedAt: new Date(2026, 11, 5, 7, 30),
        durationSeconds: 5100,
        distanceMeters: 12_440,
      })
    ).toBe('Run · Sat 5 Dec · 1 h 25 · 12.4 km')
  })

  it('leaves out the distance of a session that has none', () => {
    expect(
      describeActivity({
        name: 'Gym',
        sport: 'strength',
        startedAt: new Date(2026, 11, 6, 18, 0),
        durationSeconds: 2700,
        distanceMeters: null,
      })
    ).toBe('Strength · Sun 6 Dec · 45 min')
  })

  it('leaves out the Sport when the name already says it', () => {
    expect(
      describeActivity({
        name: 'Strength',
        sport: 'strength',
        startedAt: new Date(2026, 11, 6, 18, 0),
        durationSeconds: 2700,
        distanceMeters: null,
      })
    ).toBe('Sun 6 Dec · 45 min')
  })
})
