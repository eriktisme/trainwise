import { describe, expect, it } from 'vitest'

import {
  activityReview,
  type ReviewedActivity,
  type ReviewTurn,
  splitHeadline,
  workoutReviewViews,
} from './view'

const TODAY = new Date(2026, 11, 17, 9)

const activity = (id: string, day: number): ReviewedActivity => ({
  id,
  name: `Morning run ${id}`,
  sport: 'running',
  startedAt: new Date(2026, 11, day, 7),
  durationSeconds: 2520,
  trainingLoad: 45,
  effort: 8,
  match: {
    status: 'matched',
    workoutId: `workout-${id}`,
    workoutDate: `2026-12-${day}`,
    comparison: {
      completion: 'partly-completed',
      time: { planned: 3600, done: 2520, verdict: 'under' },
      trainingLoad: { planned: 65, done: 45, verdict: 'under' },
      steps: null,
    },
  },
})

const turn = (
  activityId: string,
  day: number,
  answer: string,
  outcome = 'answered'
): ReviewTurn => ({
  id: `${activityId}-${day}`,
  activityId,
  conversationId: `conversation-${activityId}`,
  askedAt: new Date(2026, 11, day, 8),
  answer,
  outcome,
  proposalIds: [],
})

const views = (
  turns: readonly ReviewTurn[],
  states: [string, { readAt: Date | null; dismissedAt: Date | null }][] = []
) =>
  workoutReviewViews({
    turns,
    states: new Map(states),
    activities: [activity('b', 16), activity('c', 15), activity('a', 14)],
    workoutOf: ({ id }) => (id === 'a' ? 'Tempo run' : undefined),
    today: TODAY,
  })

describe('Workout Reviews', () => {
  it('lists each written review, and leaves out one the Coach did not write', () => {
    const shown = views([
      turn('a', 14, 'Older. Rest.'),
      turn('b', 16, 'Newest.'),
      turn('c', 15, '', 'over cap'),
    ])
    expect(shown.map(({ activityId }) => activityId)).toEqual(['b', 'a'])
    expect(shown[1]?.workout.replaceAll('\u00a0', ' ')).toBe(
      'Tempo run · Mon 14 Dec'
    )
  })

  it('waits until the Athlete reads or dismisses it, on any phone', () => {
    const shown = views(
      [turn('a', 14, 'One.'), turn('b', 16, 'Two.'), turn('c', 15, 'Three.')],
      [
        ['a', { readAt: TODAY, dismissedAt: null }],
        ['b', { readAt: null, dismissedAt: TODAY }],
      ]
    )
    expect(
      shown.filter(({ waiting }) => waiting).map(({ activityId }) => activityId)
    ).toEqual(['c'])
  })

  it('adds the line written after a rating, and rests on the time, load and effort against the plan', () => {
    const [review] = views([
      turn('a', 14, 'Cut short at 42 min. Keep tomorrow easy.'),
      turn('a', 15, 'Felt far harder than planned.'),
    ])
    expect(review).toMatchObject({
      headline: 'Cut short at 42 min.',
      rest: 'Keep tomorrow easy.',
      added: 'Felt far harder than planned.',
      stats: [
        { value: '42 min', label: 'of 1 h 00 planned' },
        { value: '45', label: 'load, of 65 planned' },
        { value: '8 of 10', label: 'how hard it felt' },
      ],
    })
  })

  it('says when this month’s limit stopped it, and nothing when no review was asked for', () => {
    const turns = [turn('a', 14, '', 'over cap')]
    const none = new Map()
    expect(
      activityReview(activity('a', 14), turns, none, () => undefined, TODAY)
    ).toEqual({ kind: 'over cap' })
    expect(
      activityReview(activity('b', 16), turns, none, () => undefined, TODAY)
    ).toBeUndefined()
  })

  it('keeps a number with a decimal point inside its headline', () => {
    expect(splitHeadline('You ran 5.2 km of 8. Rest tomorrow.')).toEqual({
      headline: 'You ran 5.2 km of 8.',
      rest: 'Rest tomorrow.',
    })
  })
})
