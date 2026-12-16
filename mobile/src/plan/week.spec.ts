import type { PlannedWeek } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { addDays } from './days'
import { phase, week, workout } from './fixtures'
import {
  daysOf,
  describeShares,
  doneSeconds,
  loadShares,
  seasonPlace,
  weekOfToday,
  weeksOf,
} from './week'

const NOTHING = {
  done: new Set<string>(),
  missed: new Map(),
  activities: [],
}

// One Week as the Week view gets it, alone in its Phase.
const alone = (planned: PlannedWeek) => {
  const [only] = weeksOf([
    {
      kind: 'base',
      startsOn: planned.startsOn,
      endsOn: addDays(planned.startsOn, 6),
      weeks: [planned],
    },
  ])
  if (only === undefined) throw new Error('A week expected.')
  return only
}
const SEASON = { startsOn: '2026-11-30', endsOn: '2027-01-03' }

const weeks = weeksOf([
  phase('base', '2026-11-30', 2),
  phase('build', '2026-12-14', 3),
])

describe('the Week the Week view opens on', () => {
  it('is the one today is in, the first before the season and the last after it', () => {
    expect(weekOfToday(weeks, '2026-12-16')).toBe(2)
    expect(weekOfToday(weeks, '2026-11-01')).toBe(0)
    expect(weekOfToday(weeks, '2027-06-01')).toBe(4)
  })

  it('knows its Phase and its place in it', () => {
    expect(weeks[3]).toMatchObject({ phase: 'Build', number: 2, of: 3 })
  })
})

describe('the season around today', () => {
  it('is over once its last Phase has ended, and not before', () => {
    expect(seasonPlace(SEASON, '2027-01-03')).toBe('during')
    expect(seasonPlace(SEASON, '2027-01-04')).toBe('over')
    expect(seasonPlace(SEASON, '2026-11-29')).toBe('before')
  })
})

describe("a Week's load by Sport", () => {
  it('splits it in whole percent that add up to 100', () => {
    const shares = loadShares([
      workout('2026-12-01', 'running', 50),
      workout('2026-12-02', 'cycling', 50),
      workout('2026-12-03', 'strength', 50),
    ])

    expect(shares.map(({ percent }) => percent)).toEqual([34, 33, 33])
    expect(describeShares(shares)).toBe(
      "Run 34% · Ride 33% · Strength 33% of the week's load."
    )
  })
})

describe("a Week's days", () => {
  it('lists Monday to Sunday, a rest day empty, and says which is today', () => {
    const [first] = weeks
    if (first === undefined) throw new Error('A week expected.')

    const days = daysOf(first, [], '2026-12-01', SEASON, NOTHING)

    expect(days.map(({ weekday }) => weekday)).toEqual([
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
      'Sun',
    ])
    expect(days[0]?.workouts).toEqual([])
    expect(days[1]).toMatchObject({
      isToday: true,
      workouts: [{ title: 'Easy run', status: 'today' }],
    })
  })

  it('marks the days before the plan starts as outside it, not as rest', () => {
    const [first] = weeks
    if (first === undefined) throw new Error('A week expected.')

    const days = daysOf(
      first,
      [],
      '2026-12-02',
      {
        ...SEASON,
        startsOn: '2026-12-02',
      },
      NOTHING
    )

    expect(days.map(({ place }) => place).slice(0, 3)).toEqual([
      'before',
      'before',
      'during',
    ])
  })

  it('says a Workout is done once an Activity carried it out, today included', () => {
    const ran = '0193a1b2-0000-7000-8000-0000000000a1'
    const rode = '0193a1b2-0000-7000-8000-0000000000a2'
    const both = week('2026-11-30', [
      workout('2026-12-01', 'running', 45, { id: ran }),
      workout('2026-12-05', 'cycling', 90, { id: rode }),
    ])

    const days = daysOf(alone(both), [], '2026-12-01', SEASON, {
      ...NOTHING,
      done: new Set([ran]),
    })

    expect(days[1]?.workouts[0]?.status).toBe('done')
    expect(days[5]?.workouts[0]?.status).toBeUndefined()
  })

  it('says a Workout is missed once TrainWise marked it, and how it answered, unless an Activity has since carried it out', () => {
    const ran = '0193a1b2-0000-7000-8000-0000000000a1'
    const rode = '0193a1b2-0000-7000-8000-0000000000a2'
    const skipped = { code: 'skipped', params: { why: 'not-made-up' } }
    const both = week('2026-11-30', [
      workout('2026-12-01', 'running', 45, { id: ran }),
      workout('2026-12-05', 'cycling', 90, { id: rode }),
    ])

    const days = daysOf(alone(both), [], '2026-12-07', SEASON, {
      ...NOTHING,
      done: new Set([ran]),
      missed: new Map([
        [ran, [skipped]],
        [rode, [skipped]],
      ]),
    })

    expect(days[1]?.workouts[0]?.status).toBe('done')
    expect(days[1]?.workouts[0]?.missedNote).toBeUndefined()
    expect(days[5]?.workouts[0]?.status).toBe('missed')
    expect(days[5]?.workouts[0]?.missedNote).toMatch(/\S/)
  })

  it('shows an Activity that matched nothing on the day it was done, waiting for an answer, and one said to be extra training', () => {
    const [first] = weeks
    if (first === undefined) throw new Error('A week expected.')
    const lunch = {
      id: '0193a1b2-0000-7000-8000-0000000000c1',
      sport: 'cycling' as const,
      name: 'Lunch ride',
      startedAt: new Date(2026, 11, 3, 12, 10),
      durationSeconds: 5520,
      match: { status: 'unmatched' },
    }

    const days = daysOf(first, [], '2026-12-03', SEASON, {
      ...NOTHING,
      activities: [
        lunch,
        {
          ...lunch,
          id: 'extra',
          startedAt: new Date(2026, 11, 4, 9),
          match: { status: 'extra' },
        },
      ],
    })

    expect(days.map(({ waiting }) => waiting.map(({ id }) => id))).toEqual([
      [],
      [],
      [],
      [lunch.id],
      [],
      [],
      [],
    ])
    expect(days.map(({ extra }) => extra.map(({ id }) => id))).toEqual([
      [],
      [],
      [],
      [],
      ['extra'],
      [],
      [],
    ])
  })

  it("names each Workout's Sport in words, and its sets and Zone", () => {
    const hard = week('2026-11-30', [
      workout('2026-12-02', 'running', 55, {
        kind: 'hard',
        template: 'threshold-run',
        intervals: { repeats: 4, minutes: 8 },
        zone: 4,
      }),
    ])

    const [, , wednesday] = daysOf(
      alone(hard),
      [],
      '2026-12-01',
      SEASON,
      NOTHING
    )

    expect(wednesday?.workouts[0]).toMatchObject({
      title: 'Threshold intervals',
      detail: 'Run · 55 min · 4 × 8 min · Z4',
    })
  })
})

describe('the time done in a Week', () => {
  it('counts only Activities from its Monday to its Sunday', () => {
    const [first] = weeks
    if (first === undefined) throw new Error('A week expected.')

    const done = doneSeconds(
      [
        {
          startedAt: new Date(2026, 10, 29, 20),
          durationSeconds: 600,
          match: null,
        },
        {
          startedAt: new Date(2026, 10, 30, 7),
          durationSeconds: 1800,
          match: null,
        },
        {
          startedAt: new Date(2026, 11, 6, 21),
          durationSeconds: 3600,
          match: null,
        },
        {
          startedAt: new Date(2026, 11, 7, 6),
          durationSeconds: 900,
          match: null,
        },
      ],
      first,
      SEASON
    )

    expect(done).toBe(5400)
  })
})
