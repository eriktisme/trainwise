import { describe, expect, it } from 'vitest'

import type { Phase, ResultRange } from '@/domain/engine'

import { type WeeklyReviewInput, weeklyReviewOf } from './weekly-review'

// A Base to 2027-02-28, then a Build; the Week judged is 2027-03-08, reviewed during the Week of 2027-03-15.
const PHASES: Phase[] = [
  {
    kind: 'base',
    startsOn: '2027-02-01',
    endsOn: '2027-02-28',
    weeks: [],
    reasons: [],
  },
  {
    kind: 'build',
    startsOn: '2027-03-01',
    endsOn: '2027-04-04',
    weeks: [],
    reasons: [],
  },
]

const judgedWeek = (weekOf: string, kept: boolean) => ({
  weekOf,
  kept,
  plannedLoad: 400,
  doneLoad: kept ? 380 : 200,
})

// About 3:30, give or take 3%.
const around = (likelySeconds: number): ResultRange => ({
  fastestSeconds: Math.round(likelySeconds * 0.97),
  likelySeconds,
  slowestSeconds: Math.round(likelySeconds * 1.03),
})

const day = (date: string, ...loads: number[]) => ({
  date,
  workouts: loads.map((trainingLoad, place) => ({
    id: `${date}/${place}`,
    date,
    movedFrom: null,
    swappedWith: null,
    sport: 'running' as const,
    seconds: 3600,
    trainingLoad,
    effort: 3,
    steps: [],
  })),
})

const input = (
  changes: Partial<WeeklyReviewInput> = {}
): WeeklyReviewInput => ({
  athleteId: 'athlete',
  today: '2027-03-17',
  judged: [
    judgedWeek('2027-02-22', false),
    judgedWeek('2027-03-01', true),
    judgedWeek('2027-03-08', false),
  ],
  phases: PHASES,
  forecasts: [],
  ahead: [],
  waiting: [],
  ...changes,
})

describe('the Weekly Review', () => {
  it('waits until the Week before this one is judged', () => {
    expect(weeklyReviewOf(input({ today: '2027-03-22' }))).toBeNull()
    expect(weeklyReviewOf(input())?.week.weekOf).toBe('2027-03-08')
  })

  it("counts only the Phase's own Weeks kept", () => {
    expect(weeklyReviewOf(input())?.phase).toEqual({
      kind: 'build',
      kept: 1,
      judged: 2,
    })
  })

  it('claims a Forecast moved only when each likely time is outside the other range', () => {
    const movedTo = (likelySeconds: number) =>
      weeklyReviewOf(
        input({
          forecasts: [
            {
              goalEventId: 'marathon',
              history: [
                { weekOf: '2027-03-01', today: around(12_600) },
                { weekOf: '2027-03-08', today: around(likelySeconds) },
                { weekOf: '2027-03-15', today: around(11_000) },
              ],
            },
          ],
        })
      )?.forecasts

    expect(movedTo(12_500)).toEqual([
      { goalEventId: 'marathon', today: 'held' },
    ])
    expect(movedTo(12_000)).toEqual([
      { goalEventId: 'marathon', today: 'improved' },
    ])
  })

  it('compares the Forecast as it stood when the Week was judged, not as it moves after', () => {
    const review = weeklyReviewOf(
      input({
        judged: [
          {
            ...judgedWeek('2027-03-08', true),
            forecasts: [{ goalEventId: 'marathon', today: around(12_000) }],
          },
        ],
        forecasts: [
          {
            goalEventId: 'marathon',
            history: [
              { weekOf: '2027-03-01', today: around(12_600) },
              { weekOf: '2027-03-08', today: around(12_600) },
              { weekOf: '2027-03-15', today: around(13_200) },
            ],
          },
        ],
      })
    )

    expect(review?.forecasts).toEqual([
      { goalEventId: 'marathon', today: 'improved' },
    ])
  })

  it('previews the Week begun with its hardest day and only the Proposals changing it', () => {
    const review = weeklyReviewOf(
      input({
        ahead: [
          day('2027-03-15'),
          day('2027-03-16', 60, 30),
          day('2027-03-20', 110),
        ],
        waiting: [
          { id: 'this-week', days: ['2027-03-14', '2027-03-18'] },
          { id: 'next-week', days: ['2027-03-23'] },
        ],
      })
    )

    expect(review?.ahead).toEqual({
      weekOf: '2027-03-15',
      workoutIds: ['2027-03-16/0', '2027-03-16/1', '2027-03-20/0'],
      hardestDay: '2027-03-20',
      proposalIds: ['this-week'],
    })
  })
})
