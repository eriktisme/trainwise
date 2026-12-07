import { describe, expect, it } from 'vitest'

import type { Condition } from './condition'
import {
  conditionRows,
  conditionTiles,
  describeForm,
  describeTrend,
  spanOf,
  trendChartLabel,
} from './describe'

// One Condition a day from 1 December, as conditionByDay answers them.
const days = (
  ...values: readonly (readonly [number, number])[]
): Condition[] =>
  values.map(([fitness, fatigue], index) => ({
    day: new Date(2026, 11, 1 + index),
    fitness,
    fatigue,
    form: fitness - fatigue,
  }))

const ramp = (count: number, from: [number, number], to: [number, number]) =>
  days(
    ...Array.from({ length: count }, (_, index): [number, number] => {
      const share = count === 1 ? 1 : index / (count - 1)
      return [
        from[0] + (to[0] - from[0]) * share,
        from[1] + (to[1] - from[1]) * share,
      ]
    })
  )

describe('the Fitness and Fatigue chart summary', () => {
  const shown = ramp(29, [44.2, 40], [53.8, 60.9])

  it('says how Fitness moved over the range, and what Form is now', () => {
    expect(describeTrend(shown, 'over 3 months')).toBe(
      'Fitness rose from 44 to 54 over 3 months, and Form is -7: slightly tired.'
    )
  })

  it('gives VoiceOver where both lines start and end', () => {
    expect(trendChartLabel(shown, 'over 3 months')).toBe(
      'Chart of Fitness and Fatigue over 3 months: Fitness from 44 to 54, Fatigue from 40 to 61.'
    )
  })

  it('says Fitness held when it ends where it started', () => {
    expect(describeTrend(days([50, 40], [50.2, 52]), 'over 6 weeks')).toBe(
      'Fitness held at 50 over 6 weeks, and Form is -2: balanced.'
    )
  })

  it('names the first day when the Activities start inside the range', () => {
    expect(spanOf(shown, new Date(2026, 11, 1), '3 months')).toBe(
      'over 3 months'
    )
    expect(spanOf(days([1, 1]), new Date(2026, 10, 1), '3 months')).toBe(
      'since Tue 1 Dec'
    )
  })
})

describe('the Fitness and Fatigue table', () => {
  it('has a row a week back from today, newest first', () => {
    const rows = conditionRows(ramp(15, [40, 30], [54, 61]))

    expect(rows).toEqual([
      { day: 'Tue 15 Dec', fitness: '54', fatigue: '61', form: '-7' },
      { day: 'Tue 8 Dec', fitness: '47', fatigue: '46', form: '+1' },
      { day: 'Tue 1 Dec', fitness: '40', fatigue: '30', form: '+10' },
    ])
  })

  it('is empty with nothing to show', () => {
    expect(conditionRows([])).toEqual([])
  })
})

describe("Home's Fitness, Fatigue and Form", () => {
  it('shows each number with how Fitness moved in four weeks and how Form reads', () => {
    expect(conditionTiles(ramp(40, [40, 50], [54, 61]))).toEqual([
      { label: 'Fitness', value: '54', detail: '+10 in 4 weeks' },
      { label: 'Fatigue', value: '61', detail: 'last 7 days' },
      { label: 'Form', value: '-7', detail: 'slightly tired' },
    ])
  })

  it('counts from the first Activity when there is less than a week of history', () => {
    expect(conditionTiles(days([2, 13], [4, 20]))?.[0]).toEqual({
      label: 'Fitness',
      value: '4',
      detail: '+2 since Tue 1 Dec',
    })
  })

  it('has nothing to show before the first Activity', () => {
    expect(conditionTiles([])).toBeUndefined()
  })

  it('reads Form in words, never by its number alone', () => {
    expect(describeForm(8)).toContain('fresh')
    expect(describeForm(-7)).toBe(
      'Form is slightly negative: you are carrying some fatigue, which is normal while building.'
    )
  })
})
