import { describe, expect, it } from 'vitest'

import { whatChanged } from './changes'
import { phase } from './fixtures'
import { approving, type Trained } from './kept-days'

const TODAY = '2026-12-08'

const current = {
  phases: [
    phase('base', '2026-11-30', 4),
    phase('build', '2026-12-28', 4),
    phase('taper', '2027-01-25', 1),
  ],
}

const row = (phases: typeof current.phases, approved: boolean) => ({
  id: approved ? 'current' : 'draft',
  basedOnId: approved ? null : 'current',
  draftedAt: new Date(),
  approved,
  approvedAt: null,
  startsOn: approved ? '2026-11-30' : TODAY,
  phases,
  exerciseLists: [],
  steps: [],
  targets: [],
  reasons: [],
  tradeOffs: [],
  changes: [],
  format: null,
})
const withToday = (minutes: number) =>
  current.phases.map((each) => ({
    ...each,
    weeks: each.weeks.map((week) => ({
      ...week,
      workouts: week.workouts.map((workout) =>
        workout.date === TODAY ? { ...workout, id: 'today', minutes } : workout
      ),
    })),
  }))

/** The last line for a Draft whose Base has runs and rides of these minutes, from 60 and 90. */
const lineFor = (run: number, ride: number) => {
  const base = phase('base', '2026-11-30', 4, { run, ride })
  const phases = [base, ...current.phases.slice(1)]
  return whatChanged(current, { phases }, TODAY).at(-1)
}

describe('what a Draft changes', () => {
  it('says which Phases moved, the hours ahead, and from when the Workouts change', () => {
    const draft = {
      phases: [
        phase('base', '2026-11-30', 3),
        phase('build', '2026-12-21', 5, { run: 120, ride: 90 }),
        phase('taper', '2027-01-25', 1),
      ],
    }

    expect(whatChanged(current, draft, TODAY)).toEqual([
      'Base is now 30 November to 20 December, was 30 November to 27 December.',
      'Build is now 21 December 2026 to 24 January 2027, was 28 December 2026 to 24 January 2027.',
      'About 3 h a week ahead, was 2.5 h.',
      'Your runs get longer on 5 days, from 22 December.',
    ])
  })

  it('says a Draft with no training ahead as that, not as about 0 h', () => {
    const draft = {
      phases: [
        phase('base', '2026-11-30', 4, { run: 0, ride: 0 }),
        phase('build', '2026-12-28', 4, { run: 0, ride: 0 }),
        phase('taper', '2027-01-25', 1, { run: 0, ride: 0 }),
      ],
    }

    expect(whatChanged(current, draft, TODAY)[0]).toBe(
      'Little or no training in the weeks ahead, was 2.5 h a week.'
    )
  })

  it('says a Phase was added or dropped', () => {
    const draft = {
      phases: [
        phase('base', '2026-11-30', 4),
        phase('build', '2026-12-28', 4),
        phase('peak', '2027-01-25', 1),
      ],
    }

    expect(whatChanged(current, draft, TODAY)).toEqual([
      'Adds Peak, 25 to 31 January 2027.',
      'Drops Taper.',
    ])
  })

  it('knows a Phase by its kind and days, not its place, when one is added in front', () => {
    const draft = {
      phases: [
        phase('base', '2026-11-30', 2),
        phase('build', '2026-12-14', 2),
        phase('build', '2027-01-04', 3),
        phase('taper', '2027-01-25', 1),
      ],
    }

    expect(whatChanged(current, draft, TODAY).slice(0, 3)).toEqual([
      'Base is now 30 November to 13 December, was 30 November to 27 December.',
      'Adds Build 1, 14 to 27 December.',
      'Build 2 is now 4 to 24 January 2027, was 28 December 2026 to 24 January 2027.',
    ])
  })

  it('says the Workouts change when only their load or Zone does', () => {
    const harder = {
      phases: current.phases.map((each) => ({
        ...each,
        weeks: each.weeks.map((week) => ({
          ...week,
          workouts: week.workouts.map((workout) => ({
            ...workout,
            trainingLoad: (workout.trainingLoad ?? 0) + 10,
          })),
        })),
      })),
    }

    expect(whatChanged(current, harder, TODAY)).toEqual([
      'Workouts change on 16 days, from 8 December.',
    ])
  })

  it('says it when only the runs get longer', () => {
    expect(lineFor(66, 90)).toBe(
      'Your runs get longer on 3 days, from 8 December.'
    )
    expect(lineFor(60, 80)).toBe(
      'Your rides get shorter on 3 days, from 12 December.'
    )
    // Two Sports, or longer runs with shorter rides, have no one word for them.
    expect(lineFor(66, 80)).toBe('Workouts change on 6 days, from 8 December.')
  })

  it('says when nothing the Athlete would see changes', () => {
    expect(whatChanged(current, current, TODAY)).toEqual([
      'The same phases, workouts and exercises, made from your latest changes.',
    ])
  })

  it('says today changes until the Athlete trained, when approving keeps it as it is', () => {
    const before = withToday(60)
    const changes = (trained: Trained[]) =>
      whatChanged(
        { phases: before },
        approving(row(withToday(45), false), row(before, true), TODAY, trained),
        TODAY
      )

    expect(changes([])).toEqual(['Your run on Tue 8 Dec gets shorter.'])
    expect(
      changes([
        { startedAt: new Date(2026, 11, 8, 7), workoutId: null, match: null },
      ])
    ).toEqual([
      'The same phases, workouts and exercises, made from your latest changes.',
    ])
  })
})
