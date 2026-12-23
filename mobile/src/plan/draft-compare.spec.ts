import { describe, expect, it } from 'vitest'

import { comparePhase, compareWeek, draftReview } from './draft-compare'
import { phase, week, workout } from './fixtures'

const TODAY = '2026-12-02'

// Now: Base 4 weeks from 30 November, Build 3, Peak 1.
const current = {
  phases: [
    phase('base', '2026-11-30', 4),
    phase('build', '2026-12-28', 3),
    phase('peak', '2027-01-18', 1),
  ],
}

// Time off in Base's third week makes Base a week longer and Build a week shorter; Peak stays.
const longerBase = phase('base', '2026-11-30', 5)
const draft = {
  phases: [
    {
      ...longerBase,
      weeks: longerBase.weeks.map((each, at) =>
        at === 2 ? week(each.startsOn, []) : each
      ),
    },
    phase('build', '2027-01-04', 2),
    phase('peak', '2027-01-18', 1),
  ],
}

describe('what a draft does to the season', () => {
  const review = draftReview(current, draft, TODAY)

  it('names each phase it moves, how, and what it was, and the ones it leaves', () => {
    expect(review.moved.map(({ name, tag, was }) => [name, tag, was])).toEqual([
      ['Base', '1 week longer', 'was 30 November to 27 December · 4 weeks'],
      [
        'Build',
        '1 week shorter',
        'was 28 December 2026 to 17 January 2027 · 3 weeks',
      ],
    ])
    expect(review.same).toEqual([{ name: 'Peak', days: 'Same' }])
  })

  it('marks the moved phases on both lanes and leaves the rest plain', () => {
    expect(review.lanes.now.map(({ changed }) => changed)).toEqual([
      true,
      true,
      false,
    ])
    expect(review.lanes.draft.map(({ changed }) => changed)).toEqual([
      true,
      true,
      false,
    ])
  })

  it('says a dropped phase and a new one', () => {
    const swapped = draftReview(
      current,
      {
        phases: [
          phase('base', '2026-11-30', 4),
          phase('recovery', '2026-12-28', 3),
          phase('peak', '2027-01-18', 1),
        ],
      },
      TODAY
    )
    expect(swapped.moved.map(({ name, tag }) => [name, tag])).toEqual([
      ['Recovery', 'New'],
      ['Build', 'Dropped'],
    ])
  })
})

describe('a phase of the draft against the plan, week by week', () => {
  it('compares each week with what the plan has on its days, even in another phase', () => {
    const base = comparePhase(current, draft, 0, TODAY)
    expect(base?.was).toBe('was 30 November to 27 December · 4 weeks')
    expect(base?.weeks.map(({ note, was }) => [note, was])).toEqual([
      ['Same', ''],
      ['Same', ''],
      ['No workouts', 'was 2.5 h'],
      ['Same', ''],
      ['Was Build week 1', ''],
    ])
  })
})

describe('a week of the draft against the plan, day by day', () => {
  it('marks only the days whose workouts change, with what they were', () => {
    const days = compareWeek(
      current,
      {
        phases: [
          {
            ...phase('base', '2026-11-30', 4),
            weeks: phase('base', '2026-11-30', 4).weeks.map((each, at) =>
              at === 1
                ? week(each.startsOn, [
                    workout('2026-12-08', 'running', 40),
                    workout('2026-12-12', 'cycling', 90),
                  ])
                : each
            ),
          },
        ],
      },
      '2026-12-07',
      [],
      new Date(2026, 11, 2)
    )
    expect(
      days.filter(({ changed }) => changed).map(({ label }) => label)
    ).toEqual(['Tue 8 Dec'])
    expect(days[1]?.was.map(({ detail }) => detail)).toEqual([
      expect.stringMatching(/^1 h 00/),
    ])
  })
})
