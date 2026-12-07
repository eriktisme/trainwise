import { describe, expect, it } from 'vitest'

import { describeActivity, formatDistance, formatDuration } from './format'

describe('formatDuration', () => {
  it('shows hours and minutes, with the minutes always two digits', () => {
    expect(formatDuration(5100)).toBe('1 h 25')
    expect(formatDuration(3720)).toBe('1 h 02')
  })

  it('shows minutes alone under an hour', () => {
    expect(formatDuration(2700)).toBe('45 min')
  })

  it('rounds to the nearest minute, carrying into the hour', () => {
    expect(formatDuration(3599)).toBe('1 h 00')
  })
})

describe('formatDistance', () => {
  it('shows kilometres to one decimal', () => {
    expect(formatDistance(12_440)).toBe('12.4 km')
    expect(formatDistance(10_000)).toBe('10.0 km')
  })

  it('shows metres under a kilometre', () => {
    expect(formatDistance(850)).toBe('850 m')
  })
})

describe('describeActivity', () => {
  it('leaves out the distance of a session that has none', () => {
    expect(
      describeActivity({
        sport: 'strength',
        startedAt: new Date(2026, 11, 6, 18, 0),
        durationSeconds: 2700,
        distanceMeters: null,
      })
    ).toBe('Strength · Sun 6 Dec · 45 min')
  })
})
