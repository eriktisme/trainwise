import { describe, expect, it } from 'vitest'

import { whatChanged } from './changes'
import { phase } from './fixtures'

const TODAY = '2026-12-08'

const current = {
  phases: [
    phase('base', '2026-11-30', 4),
    phase('build', '2026-12-28', 4),
    phase('taper', '2027-01-25', 1),
  ],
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
      'Workouts change on 5 days, from 22 December.',
    ])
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

  it('says when nothing the Athlete would see changes', () => {
    expect(whatChanged(current, current, TODAY)).toEqual([
      'The same phases and workouts, made from your latest changes.',
    ])
  })
})
