import { describe, expect, it } from 'vitest'

import {
  checkGoalEvent,
  EMPTY_INPUT,
  furthestDate,
  type GoalEventInput,
  inputOf,
  slowTargetWarning,
  timeReading,
} from './form'

const TODAY = '2026-12-07'

const half: GoalEventInput = {
  name: '  Autumn half marathon ',
  date: '2027-10-03',
  sport: 'running',
  distance: '21,1',
  courseType: 'hilly',
  climbing: '300',
  priority: 'A',
  minimum: '1:45',
  stretch: '1:40',
}

const problemsOf = (input: Partial<GoalEventInput>, keptDate?: string) => {
  const checked = checkGoalEvent({ ...half, ...input }, TODAY, { keptDate })
  return checked.ok ? {} : checked.problems
}

describe('the goal event form', () => {
  it('turns what the Athlete typed into the Goal Event TrainWise takes', () => {
    expect(checkGoalEvent(half, TODAY)).toEqual({
      ok: true,
      event: {
        name: 'Autumn half marathon',
        date: '2027-10-03',
        sport: 'running',
        distanceMeters: 21_100,
        climbingMeters: 300,
        courseType: 'hilly',
        priority: 'A',
        minimumTarget: { kind: 'time', seconds: 6300 },
        stretchTarget: { kind: 'time', seconds: 6000 },
      },
    })
  })

  it('gives a course the climbing typed, with commas for thousands, blank as unknown, and refuses what is not whole metres', () => {
    const climbing = (text: string) => {
      const checked = checkGoalEvent(
        { ...half, sport: 'cycling', climbing: text },
        TODAY
      )
      return checked.ok ? checked.event.climbingMeters : checked.problems
    }

    expect(climbing('1,200')).toBe(1200)
    expect(climbing(' ')).toBeNull()
    expect(climbing('1.2')).toHaveProperty('climbing')
    expect(climbing('100001')).toHaveProperty('climbing')
  })

  it('takes no times as simply finishing, with no stretch Target', () => {
    const checked = checkGoalEvent(
      { ...half, minimum: '', stretch: ' ' },
      TODAY
    )

    expect(checked.ok && checked.event.minimumTarget).toEqual({
      kind: 'finish',
    })
    expect(checked.ok && checked.event.stretchTarget).toBeNull()
  })

  it('takes a stretch time over simply finishing', () => {
    expect(problemsOf({ minimum: '', stretch: '3:59:59' })).toEqual({})
  })

  it('asks for every field an empty form leaves out', () => {
    expect(new Set(Object.keys(problemsOf(EMPTY_INPUT)))).toEqual(
      new Set(['date', 'distance', 'name'])
    )
  })

  it.each([
    ['a blank name', { name: '   ' }, 'name'],
    ['a name over 120 characters', { name: 'a'.repeat(121) }, 'name'],
    ['a name with a line break', { name: 'Autumn\nhalf' }, 'name'],
    ['a date that has passed', { date: '2026-12-06' }, 'date'],
    ['a date more than two years ahead', { date: '2028-12-08' }, 'date'],
    ['a distance that is not a number', { distance: 'half' }, 'distance'],
    ['a distance over 2,000 km', { distance: '2000.001' }, 'distance'],
    ['a distance of 0 km', { distance: '0' }, 'distance'],
    ['a distance with a thousands comma', { distance: '1,200' }, 'distance'],
    [
      'a distance with three digits after a comma',
      { distance: '42,195' },
      'distance',
    ],
    ['a time of zero', { minimum: '0:00' }, 'minimum'],
    ['a time that is not hours and minutes', { minimum: '105' }, 'minimum'],
    ['a time with 60 minutes', { minimum: '1:60' }, 'minimum'],
    ['a time over 14 days', { minimum: '336:00:01' }, 'minimum'],
    ['a stretch time as slow as the minimum', { stretch: '1:45' }, 'stretch'],
  ] as const)('refuses %s', (_, input, field) => {
    expect(Object.keys(problemsOf(input))).toEqual([field])
  })

  it('takes a distance of exactly 2,000 km and a time of exactly 14 days', () => {
    expect(
      problemsOf({ distance: '2000', minimum: '336:00', stretch: '' })
    ).toEqual({})
  })

  it('takes a date two years ahead to the day', () => {
    expect(problemsOf({ date: '2028-12-07' })).toEqual({})
  })

  it('refuses a date more than two years ahead even when the Goal Event already had it', () => {
    expect(
      Object.keys(problemsOf({ date: '2030-10-04' }, '2030-10-04'))
    ).toEqual(['date'])
  })

  it('ends two years from 29 February on 28 February', () => {
    expect(furthestDate('2028-02-29')).toBe('2030-02-28')
  })

  it('keeps a date that has passed when the Goal Event already had it', () => {
    expect(problemsOf({ date: '2026-11-01' }, '2026-11-01')).toEqual({})
  })

  it('shows a Goal Event as the Athlete would type it, and reads it back the same', () => {
    const event = {
      id: '0193a1b2-0000-7000-8000-0000000000a1',
      name: 'Marathon',
      date: '2027-04-11',
      sport: 'running',
      distanceMeters: 42_195,
      climbingMeters: 120,
      courseType: 'rolling',
      priority: 'A',
      minimumTarget: { kind: 'time', seconds: 13_530 },
      stretchTarget: null,
    } as const

    const input = inputOf(event)
    const checked = checkGoalEvent(input, TODAY)

    expect(input).toMatchObject({ distance: '42.195', minimum: '3:45:30' })
    expect(checked).toEqual({ ok: true, event: { ...event, id: undefined } })
  })

  it('reads a comma with one or two digits after it as a decimal mark', () => {
    const checked = checkGoalEvent({ ...half, distance: '42,19' }, TODAY)

    expect(checked.ok && checked.event.distanceMeters).toBe(42_190)
  })

  it('says why each kind of distance or time is refused', () => {
    expect(problemsOf({ distance: '1,200' }).distance).toBe(
      'Use a point for decimals, such as 42.195, and no comma for thousands.'
    )
    expect(problemsOf({ distance: '0' }).distance).toBe(
      'Make the distance more than 0 km.'
    )
    expect(problemsOf({ minimum: '0:00' }).minimum).toBe(
      'Make the time longer than zero.'
    )
    expect(problemsOf({ minimum: '336:00:01' }).minimum).toBe(
      'Keep the time to 14 days or less.'
    )
  })

  it('refuses a new Goal Event once the Athlete has 100', () => {
    const checked = checkGoalEvent(half, TODAY, { others: 100 })

    expect(checked.ok ? {} : checked.problems).toEqual({
      limit:
        'You can have up to 100 goal events. Remove one you no longer need first.',
    })
    expect(checkGoalEvent(half, TODAY, { others: 99 }).ok).toBe(true)
  })

  it('reads a typed time back in words, so 45:00 shows as 45 hours', () => {
    expect(timeReading('45:00')).toBe('45 h 00 min')
    expect(timeReading('0:45')).toBe('45 min')
    expect(timeReading('3:29:59')).toBe('3 h 29 min 59 s')
    expect(timeReading('')).toBeNull()
    expect(timeReading('soon')).toBeNull()
  })

  it('warns when the time is slower than 20 min per km running or 5 km/h cycling', () => {
    const tenK = { ...half, distance: '10', stretch: '' }

    expect(slowTargetWarning({ ...tenK, minimum: '45:00' })).toBe(
      'That is slower than 20 min per km. Check it is hours and minutes.'
    )
    expect(slowTargetWarning({ ...tenK, minimum: '3:20' })).toBeNull()
    expect(
      slowTargetWarning({ ...tenK, sport: 'cycling', minimum: '2:01' })
    ).toBe('That is slower than 5 km/h. Check it is hours and minutes.')
    expect(
      slowTargetWarning({ ...tenK, sport: 'cycling', minimum: '2:00' })
    ).toBeNull()
    expect(slowTargetWarning({ ...tenK, minimum: '' })).toBeNull()
  })
})
