import type { Sport } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { prefilled, toggled, whyRefused } from './rules'

const now = new Date('2027-03-01T12:00:00Z')

const daysAgo = (days: number) =>
  new Date(now.getTime() - days * 24 * 60 * 60 * 1000)

const trained = (sport: Sport, ...days: number[]) =>
  days.map((each) => ({ sport, startedAt: daysAgo(each) }))

describe('what setup ticks before the Athlete says', () => {
  it('ticks each Sport trained at least twice in the last twelve weeks', () => {
    expect(
      prefilled({
        activities: [
          ...trained('running', 2, 9, 30),
          ...trained('cycling', 10, 80),
          ...trained('strength', 5),
        ],
        goalEvents: [],
        now,
      })
    ).toEqual(['running', 'cycling'])
  })

  it('leaves out training older than twelve weeks, and mobility', () => {
    expect(
      prefilled({
        activities: [
          ...trained('cycling', 90, 120),
          ...trained('mobility', 1, 2, 3),
          ...trained('running', 1, 3),
        ],
        goalEvents: [],
        now,
      })
    ).toEqual(['running'])
  })

  it('ticks the Sport of a Goal Event still ahead, but not of one passed', () => {
    expect(
      prefilled({
        activities: [],
        goalEvents: [
          { sport: 'cycling', date: '2027-06-20' },
          { sport: 'running', date: '2027-02-14' },
        ],
        now,
      })
    ).toEqual(['cycling'])
  })

  it('ticks nothing for an Athlete with no recent training and no Goal Event', () => {
    expect(prefilled({ activities: [], goalEvents: [], now })).toEqual([])
  })
})

describe('choosing Sports', () => {
  it('keeps the Sports in one order however they were ticked', () => {
    expect(toggled(toggled(['strength'], 'cycling'), 'running')).toEqual([
      'running',
      'cycling',
      'strength',
    ])
    expect(toggled(['running', 'cycling'], 'running')).toEqual(['cycling'])
  })

  it('needs Run or Ride, since strength and mobility are planned around them', () => {
    expect(whyRefused(['strength'])).toBe('no endurance sport')
    expect(whyRefused(['mobility'])).toBe('no endurance sport')
    expect(whyRefused([])).toBe('no endurance sport')
    expect(whyRefused(['cycling', 'strength'])).toBeUndefined()
  })
})
