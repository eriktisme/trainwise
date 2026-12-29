import type { PlannedPhase, PlannedWorkout } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import type { WeeklyReviewRow } from './rows'
import {
  isCurrent,
  reviewedDays,
  weeklyReviewView,
  type WeeklyReviewInputs,
} from './view'

const GOAL = '0193a1b2-0000-7000-8000-00000000a001'

const review = (change: Partial<WeeklyReviewRow> = {}): WeeklyReviewRow => ({
  id: '0193a1b2-0000-7000-8000-00000000b001',
  weekOf: '2026-12-07',
  kept: true,
  plannedLoad: 455,
  doneLoad: 412,
  phase: { kind: 'build', kept: 3, judged: 4 },
  wins: [],
  forecasts: [{ goalEventId: GOAL, today: 'improved' }],
  ahead: {
    weekOf: '2026-12-14',
    workoutIds: [],
    hardestDay: '2026-12-17',
    proposalIds: [],
  },
  openedAt: null,
  ...change,
})

const workout = (
  date: string,
  change: Partial<PlannedWorkout> = {}
): PlannedWorkout => ({
  date,
  sport: 'running',
  kind: 'easy',
  template: 'easy-run',
  minutes: 45,
  trainingLoad: 40,
  goalEventId: null,
  intervals: null,
  zone: 2,
  ...change,
})

const plan = {
  startsOn: '2026-12-01',
  phases: [
    {
      kind: 'build',
      startsOn: '2026-12-01',
      endsOn: '2027-03-01',
      weeks: [
        {
          startsOn: '2026-12-14',
          workouts: [
            workout('2026-12-15'),
            workout('2026-12-17', {
              kind: 'hard',
              template: 'threshold-run',
              minutes: 60,
            }),
            workout('2026-12-19', {
              sport: 'cycling',
              kind: 'long',
              template: 'long-ride',
              minutes: 180,
            }),
          ],
        },
      ],
    },
  ] as unknown as PlannedPhase[],
}

const inputs = (
  change: Partial<WeeklyReviewInputs> = {}
): WeeklyReviewInputs => ({
  review: review(),
  today: '2026-12-14',
  timeOff: [],
  goalEventName: (id) => (id === GOAL ? 'City Half Marathon' : undefined),
  plan,
  changedDays: new Set(),
  ...change,
})

describe('the Weekly Review in words', () => {
  it('says a kept Week with its share, its Phase and how the Forecast moved', () => {
    const view = weeklyReviewView(inputs())
    expect(view).toMatchObject({
      span: '7 to 13 December',
      verdict: 'kept',
      title: 'You kept last week',
      detail:
        'You did 91% of the Training Load planned, changes you accepted included.',
      load: { done: 412, planned: 455 },
      phase: {
        title: 'Build Phase',
        words: '3 of 4 Build Weeks kept so far, this one included.',
      },
      forecasts: [
        {
          name: 'City Half Marathon',
          icon: 'arrow-up',
          words: 'Your range today moved faster.',
        },
      ],
    })
  })

  it('says a Week not kept without blame, and that nothing carries over', () => {
    const view = weeklyReviewView(
      inputs({ review: review({ kept: false, doneLoad: 264 }) })
    )
    expect(view.verdict).toBe('not-kept')
    expect(view.title).toBe('Last week was lighter than planned')
    expect(view.detail).toBe(
      'You did 58% of the Training Load planned. Nothing carries over, so there is nothing to make up.'
    )
  })

  it('counts the days of time off in the Week judged, which count as kept', () => {
    const view = weeklyReviewView(
      inputs({
        review: review({ plannedLoad: 230, doneLoad: 198 }),
        // Ends on the Wednesday; one that starts after the Week never counts.
        timeOff: [
          { startsOn: '2026-12-05', endsOn: '2026-12-09' },
          { startsOn: '2026-12-20', endsOn: null },
        ],
      })
    )
    expect(view.title).toBe('Kept, with 3 days of time off')
    expect(view.detail).toBe(
      'Days of time off count as kept. On the other 4 you did 86% of the plan.'
    )
  })

  it('leaves out a Forecast with no move and one for a Goal Event the phone no longer has', () => {
    const view = weeklyReviewView(
      inputs({
        review: review({
          forecasts: [
            { goalEventId: GOAL, today: null },
            {
              goalEventId: '0193a1b2-0000-7000-8000-00000000a002',
              today: 'held',
            },
          ],
        }),
      })
    )
    expect(view.forecasts).toEqual([])
  })

  it('lists this week day by day, with the hardest day and the days a waiting change moves', () => {
    const view = weeklyReviewView(
      inputs({ changedDays: new Set(['2026-12-19', '2026-12-20']) })
    )
    expect(
      view.ahead.map(({ weekday, workouts, hardest, changes }) => [
        weekday,
        // Spaces as read, whatever keeps a duration on one line.
        workouts.map(({ what }) => what.replace(/\s/g, ' ')).join(', '),
        hardest,
        changes,
      ])
    ).toEqual([
      ['Mon', '', false, false],
      ['Tue', 'Easy run · 45 min', false, false],
      ['Wed', '', false, false],
      ['Thu', 'Threshold intervals · 1 h 00', true, false],
      ['Fri', '', false, false],
      ['Sat', 'Long ride · 3 h 00', false, true],
      ['Sun', '', false, true],
    ])
  })

  it('is current only through the week it looks ahead to', () => {
    expect(isCurrent(review(), '2026-12-14')).toBe(true)
    expect(isCurrent(review(), '2026-12-20')).toBe(true)
    expect(isCurrent(review(), '2026-12-21')).toBe(false)
  })
})

describe('the way back to the Weekly Review from a Week', () => {
  const TODAY = '2026-12-16'

  it('stays once it was opened, on the Week it judged and the Week it looks ahead to', () => {
    const opened = review({ openedAt: '2026-12-14T07:30:00.000Z' })
    const words = 'Looks back on 7 to 13 December'
    expect(reviewedDays(opened, '2026-12-07', TODAY)).toBe(words)
    expect(reviewedDays(opened, '2026-12-14', TODAY)).toBe(words)
  })

  it('is on no other Week, and on none without a review', () => {
    expect(reviewedDays(review(), '2026-12-21', TODAY)).toBeUndefined()
    expect(reviewedDays(undefined, '2026-12-14', TODAY)).toBeUndefined()
  })
})
