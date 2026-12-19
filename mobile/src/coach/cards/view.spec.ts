import { describe, expect, it } from 'vitest'

import {
  SAMPLE_READINESS_CARD,
  SAMPLE_TODAY,
  SAMPLE_WEEK_CARD,
  SAMPLE_WORKOUT_CARD,
} from './samples'
import { changedSince, mainSetOf, weekCardView } from './view'

describe('the Week card', () => {
  const view = weekCardView(SAMPLE_WEEK_CARD, SAMPLE_TODAY)
  const row = (weekday: string) =>
    view.days.find((day) => day.weekday === weekday)?.rows

  it('says how each day went against its Workout, in words beside its bar', () => {
    expect(
      view.days.map(({ weekday, rows }) => [
        weekday,
        rows.map(({ title, tag, time }) => [title, tag, time]),
      ])
    ).toEqual([
      ['Mon', [['Run · 10.0 km', 'extra', '59 min']]],
      ['Tue', [['Tempo run', 'not-as-written', '40 of 45 min']]],
      ['Wed', [['Strength', 'missed', '0 of 40 min']]],
      ['Thu', [['Endurance ride', 'done', '1 h 20 of 1 h 30']]],
      ['Fri', []],
      ['Sat', [['Long run', 'today', '1 h 40 planned']]],
      ['Sun', [['Endurance ride', undefined, '1 h 00 planned']]],
    ])
  })

  it('reads the days before a mid-week plan as one row', () => {
    const begun = weekCardView(
      {
        ...SAMPLE_WEEK_CARD,
        covers: { from: '2026-12-19', until: '2026-12-20' },
        workouts: SAMPLE_WEEK_CARD.workouts.filter(
          ({ date }) => date >= '2026-12-19'
        ),
        activities: [],
      },
      SAMPLE_TODAY
    )
    expect(
      begun.days.map(({ weekday, outside }) => [weekday, outside])
    ).toEqual([
      ['Mon to Fri', 'Before your plan starts'],
      ['Sat', undefined],
      ['Sun', undefined],
    ])
  })

  it('draws every bar on one time scale, the longest row filling it', () => {
    expect(row('Sat')?.[0]?.planned).toBe(1)
    expect(row('Thu')?.[0]).toMatchObject({ planned: 0.9, done: 0.8 })
  })

  it('opens the Workout not done as written from its own line', () => {
    expect(view.notAsWritten).toEqual({
      activityId: SAMPLE_WEEK_CARD.activities[1]?.id,
      words: 'Tuesday’s Tempo run, planned against done',
    })
  })
})

it('shows the main set’s time and the band it was held to, leaving the warm-up and cool-down out', () => {
  expect(mainSetOf(SAMPLE_WORKOUT_CARD)).toMatchObject({
    done: '6',
    planned: 'of 20 min',
    share: 0.3,
    band: { low: 152, high: 157, value: 136 },
  })
})

describe('changed since the answer', () => {
  const week = {
    kind: 'week' as const,
    activityIds: SAMPLE_WEEK_CARD.activities.map(({ id }) => id),
    workouts: SAMPLE_WEEK_CARD.workouts.map(({ id, minutes }) => ({
      id,
      minutes,
    })),
  }

  it('says nothing while the phone holds what the card drew', () => {
    expect(changedSince(SAMPLE_WEEK_CARD, week)).toBeUndefined()
    expect(
      changedSince(SAMPLE_READINESS_CARD, {
        kind: 'readiness',
        judgement: 'go-easier',
      })
    ).toBeUndefined()
  })

  it('says so once an Activity arrives or the plan moves', () => {
    expect(
      changedSince(SAMPLE_WEEK_CARD, {
        ...week,
        activityIds: [...week.activityIds, 'new'],
      })
    ).toMatch(/^An activity arrived after it/)
    expect(
      changedSince(SAMPLE_WEEK_CARD, {
        ...week,
        workouts: week.workouts.slice(1),
      })
    ).toMatch(/^Your plan for this week changed/)
    expect(
      changedSince(SAMPLE_READINESS_CARD, {
        kind: 'readiness',
        judgement: 'ready',
      })
    ).toMatch(/^Readiness was worked out again/)
  })
})
