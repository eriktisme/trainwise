import type { Interruption } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { phase, week, workout } from './fixtures'
import { milestones, seasonEntries } from './season'

const RACE = '0193a1b2-0000-7000-8000-000000000001'
const TODAY = '2026-12-08'

const holiday: Interruption = {
  id: '0193a1b2-0000-7000-8000-000000000002',
  type: 'holiday',
  startsOn: '2027-01-04',
  endsOn: '2027-01-10',
  restriction: null,
  easeBack: false,
}

const raceWeek = week('2027-01-18', [
  workout('2027-01-19', 'running', 30),
  workout('2027-01-24', 'running', 0, {
    kind: 'goal-event',
    minutes: null,
    trainingLoad: null,
    goalEventId: RACE,
    zone: null,
  }),
])

const season = [
  phase('base', '2026-11-30', 4),
  phase('build', '2026-12-28', 3),
  { ...phase('taper', '2027-01-18', 1), weeks: [raceWeek] },
]

const purposeOf = (change: Partial<Interruption>) =>
  seasonEntries({
    phases: season,
    goalEvents: [],
    timeOff: [{ ...holiday, ...change }],
    today: TODAY,
  }).find(({ kind }) => kind === 'time-off')?.purpose

describe('the season, phase by phase', () => {
  const entries = seasonEntries({
    phases: season,
    goalEvents: [{ id: RACE, name: 'Winter 10 km', priority: 'A' }],
    timeOff: [holiday],
    today: TODAY,
  })

  it('puts time off and Goal Events among the Phases, in the order they come', () => {
    expect(entries.map(({ name }) => name)).toEqual([
      'Base',
      'Build',
      'Time off · holiday',
      'Taper',
      'Winter 10 km · A',
    ])
  })

  it('says which Week of which Phase today is in, and no other', () => {
    expect(
      entries.flatMap((entry) =>
        entry.kind === 'phase' && entry.here !== undefined
          ? [[entry.name, entry.here]]
          : []
      )
    ).toEqual([['Base', { week: 2, of: 4 }]])
  })

  it('gives each Phase its run and ride share of the load, adding up to 100, and its hours a week', () => {
    const base = entries[0]

    expect(base).toMatchObject({
      share: { run: 40, ride: 60 },
      hours: '2.5 h a week',
    })
  })

  it('says no workouts are planned in time off only when it stops all training', () => {
    expect(purposeOf({})).toMatch(/^No workouts planned\. /)
    expect(purposeOf({ stillPossible: ['running'] })).toMatch(
      /^You can still run\. /
    )
    expect(purposeOf({ stillPossible: ['running', 'cycling'] })).toMatch(
      /^You can still run and ride\. /
    )
  })

  it('numbers a kind of Phase that comes more than once', () => {
    const twice = seasonEntries({
      phases: [
        phase('build', '2026-11-30', 2),
        phase('recovery', '2026-12-14', 1),
        phase('build', '2026-12-21', 2),
      ],
      goalEvents: [],
      timeOff: [],
      today: TODAY,
    })

    expect(twice.map(({ name }) => name)).toEqual([
      'Build 1',
      'Recovery',
      'Build 2',
    ])
  })
})

describe('the milestones ahead', () => {
  it('marks the first day the long run and the long ride reach their longest, and the taper, and drops what has passed', () => {
    const longs = phase('build', '2026-11-30', 3)
    const [first, second, third] = longs.weeks
    if (first === undefined || second === undefined || third === undefined)
      throw new Error('Three weeks expected.')
    const withLongs = {
      ...longs,
      weeks: [
        week(first.startsOn, [
          workout('2026-12-06', 'cycling', 240, { kind: 'long' }),
        ]),
        week(second.startsOn, [
          workout('2026-12-13', 'running', 120, { kind: 'long' }),
        ]),
        week(third.startsOn, [
          workout('2026-12-20', 'running', 120, { kind: 'long' }),
        ]),
      ],
    }

    const found = milestones(
      [withLongs, phase('taper', '2026-12-21', 1)],
      TODAY
    )

    expect(found.map(({ title, day }) => [title, day])).toEqual([
      ['Longest run, 2 h 00', 'Sun 13 Dec'],
      ['Taper starts', 'Mon 21 Dec'],
    ])
  })
})
