import { describe, expect, it } from 'vitest'

import type { NewActivity } from '@/domain/contexts/training'
import { clockIn, dayIn } from '@/domain/platform/time-zone'

import { ROSTER, syntheticAthlete, type SyntheticAthlete } from './roster'
import { simulateSeason } from './season'

// A Thursday afternoon, so the last week is part done.
const ENDS_ON = new Date('2027-01-14T15:00:00Z')
const WEEKS = 24
const WEEK = 7 * 24 * 60 * 60 * 1000
const FIRST_MONDAY = Date.parse('2027-01-11T00:00:00Z') - (WEEKS - 1) * WEEK

const simulated = (key: SyntheticAthlete['key'], seed = 'spec') =>
  simulateSeason(syntheticAthlete(key), { seed, endsOn: ENDS_ON, weeks: WEEKS })

const seasonOf = (key: SyntheticAthlete['key'], seed = 'spec') =>
  simulated(key, seed).activities

// Leaves out the last week, which is only part done.
const weeklyHours = (season: NewActivity[]): number[] => {
  const hours = Array.from({ length: WEEKS - 1 }, () => 0)
  for (const activity of season) {
    const week = Math.floor(
      (activity.startedAt.getTime() - FIRST_MONDAY) / WEEK
    )
    if (week < WEEKS - 1)
      hours[week] = (hours[week] ?? 0) + activity.durationSeconds / 3600
  }
  return hours
}

describe('a simulated season', () => {
  it('is the same, ID for ID, for the same seed, and different for another', () => {
    for (const { key } of ROSTER) {
      expect(simulated(key)).toEqual(simulated(key))
      expect(seasonOf(key, 'other').map((a) => a.id)).not.toEqual(
        seasonOf(key).map((a) => a.id)
      )
    }
  })

  it('runs from the first week up to the end, and never past it', () => {
    for (const { key } of ROSTER) {
      const starts = seasonOf(key).map((activity) =>
        activity.startedAt.getTime()
      )

      expect(Math.min(...starts)).toBeLessThan(FIRST_MONDAY + WEEK)
      expect(Math.max(...starts)).toBeLessThan(ENDS_ON.getTime())
      expect(Math.max(...starts)).toBeGreaterThan(ENDS_ON.getTime() - WEEK)
    }
  })

  it('fills each of its weeks when it ends as a Monday begins, as a fast-forwarded season does', () => {
    const endsOn = new Date('2027-01-11T00:00:00Z')
    const starts = simulateSeason(syntheticAthlete('novice'), {
      seed: 'spec',
      endsOn,
      weeks: 2,
    }).activities.map((activity) => activity.startedAt.getTime())

    expect(Math.min(...starts)).toBeLessThan(endsOn.getTime() - WEEK)
  })

  it("starts each of rising's sessions at its hour and on its day in Sydney, either side of the clocks going back", () => {
    const rising = syntheticAthlete('rising')
    const planned = new Map(
      rising
        .weekOf(0, 1, Math.random)
        .map(({ name, day, startHour }) => [name, { day, startHour }])
    )
    // Sydney's clocks go back on Sunday 4 April 2027.
    const season = simulateSeason(rising, {
      seed: 'spec',
      endsOn: new Date('2027-04-19T00:00:00Z'),
      weeks: 4,
    }).activities
    const local = (at: Date) => ({
      day:
        (new Date(`${dayIn(at, rising.timeZone)}T00:00:00Z`).getUTCDay() + 6) %
        7,
      startHour: Number(clockIn(at, rising.timeZone).slice(0, 2)),
    })

    expect(season.map(({ startedAt }) => local(startedAt))).toEqual(
      season.map(({ name }) => planned.get(name))
    )
  })

  it('keeps the two-event athlete on 6 to 9 hours a week, apart from two weeks off ill', () => {
    const hours = weeklyHours(seasonOf('two-event'))

    const off = hours.flatMap((total, week) => (total === 0 ? [week] : []))
    expect(off).toHaveLength(2)
    expect(off[1]).toBe((off[0] ?? 0) + 1)
    for (const total of hours.filter((week) => week > 0)) {
      expect(total).toBeGreaterThanOrEqual(6)
      expect(total).toBeLessThanOrEqual(9)
    }
  })

  it('gives the two-event athlete runs, rides and one gym session a week', () => {
    const season = seasonOf('two-event')
    const strength = season.filter((a) => a.sport === 'strength')

    expect(new Set(season.map((a) => a.sport))).toEqual(
      new Set(['running', 'cycling', 'strength'])
    )
    expect(strength).toHaveLength(WEEKS - 3 + 1)
  })

  it('keeps the novice on 3 to 4 hours a week, running and never riding', () => {
    const season = seasonOf('novice')

    expect(season.some((a) => a.sport === 'cycling')).toBe(false)
    for (const total of weeklyHours(season)) {
      expect(total).toBeGreaterThanOrEqual(3)
      expect(total).toBeLessThanOrEqual(4)
    }
  })

  it("changes the time-crunched athlete's hours from week to week", () => {
    const hours = weeklyHours(seasonOf('time-crunched'))

    expect(Math.max(...hours) - Math.min(...hours)).toBeGreaterThan(3)
    const unchanged = hours.filter(
      (total, week) =>
        week > 0 && Math.abs(total - (hours[week - 1] ?? 0)) < 0.25
    )
    expect(unchanged.length).toBeLessThan(hours.length / 4)
  })

  it('records a distance for runs and rides, a power only for rides, and neither for the gym', () => {
    for (const activity of seasonOf('two-event')) {
      const moves = activity.sport === 'running' || activity.sport === 'cycling'
      expect(activity.distanceMeters !== null).toBe(moves)
      expect(activity.averagePower !== null).toBe(activity.sport === 'cycling')
    }
  })
})
