import { describe, expect, it } from 'vitest'

import type { Condition } from './condition'
import {
  conditionRows,
  conditionTiles,
  dayReadout,
  describeForm,
  describeTrend,
  formBand,
  spanOf,
  trendChartLabel,
} from './describe'

// One Condition a day from 1 December, as conditionByDay answers them.
const days = (...values: readonly (readonly [number, number])[]): Condition[] =>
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
      'Fitness rose from 44 to 54 over 3 months, and Form is \u22127: optimal.'
    )
  })

  it('gives VoiceOver where both lines start and end', () => {
    expect(trendChartLabel(shown, 'over 3 months')).toBe(
      'Chart of Fitness and Fatigue over 3 months: Fitness from 44 to 54, Fatigue from 40 to 61.'
    )
  })

  it('says Fitness held when it ends where it started', () => {
    expect(describeTrend(days([50, 40], [50.2, 52]), 'over 6 weeks')).toBe(
      'Fitness held at 50 over 6 weeks, and Form is \u22122: grey zone.'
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
      {
        day: 'Tue 15 Dec',
        fitness: '54',
        fatigue: '61',
        form: '\u22127',
        peakFatigue: '61',
      },
      {
        day: 'Tue 8 Dec',
        fitness: '47',
        fatigue: '46',
        form: '+1',
        peakFatigue: '46',
      },
      {
        day: 'Tue 1 Dec',
        fitness: '40',
        fatigue: '30',
        form: '+10',
        peakFatigue: '30',
      },
    ])
  })

  it("gives each week's highest Fatigue, which a row a week would hide", () => {
    const rows = conditionRows(
      days(
        [50, 40],
        [50, 70],
        [50, 45],
        [50, 44],
        [50, 43],
        [50, 42],
        [50, 41],
        [50, 40]
      )
    )

    expect(
      rows.map(({ fatigue, peakFatigue }) => [fatigue, peakFatigue])
    ).toEqual([
      ['40', '70'],
      ['40', '40'],
    ])
  })

  it('gives the year of a row from another year', () => {
    const rows = conditionRows([
      { day: new Date(2025, 11, 31), fitness: 1, fatigue: 1, form: 0 },
      ...days(...Array.from({ length: 7 }, (): [number, number] => [1, 1])),
    ])

    expect(rows.at(-1)?.day).toBe('Wed 31 Dec 2025')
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
      { label: 'Form', value: '\u22127', detail: 'optimal' },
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

  it('reads Form as a share of Fitness, in words, never by its number alone', () => {
    const [today] = days([54, 61])
    expect(today && describeForm(today)).toBe(
      'So far today, Form is \u221213% of your Fitness: you are carrying the fatigue that builds Fitness.'
    )
  })

  it("places Form in Intervals.icu's zones by its share of Fitness", () => {
    const zones = (
      [
        [100, 79],
        [100, 80],
        [100, 95],
        [100, 96],
        [100, 105],
        [100, 109],
        [100, 110],
        [100, 130],
        [100, 131],
        [0, 0],
      ] as const
    ).map(([fitness, fatigue]) =>
      formBand({
        day: new Date(2026, 11, 1),
        fitness,
        fatigue,
        form: fitness - fatigue,
      })
    )

    expect(zones).toEqual([
      'transition',
      'fresh',
      'fresh',
      'grey zone',
      'grey zone',
      'grey zone',
      'optimal',
      'optimal',
      'high risk',
      'grey zone',
    ])
  })
})

describe('the Fitness and Fatigue readout', () => {
  it('gives the day pressed, and calls the last day today', () => {
    const [first, last] = days([50, 40], [54.2, 60.9])

    expect(first && dayReadout(first, new Date(2026, 11, 2))).toBe(
      'Tue 1 Dec: Fitness 50 · Fatigue 40 · Form +10'
    )
    expect(last && dayReadout(last, new Date(2026, 11, 2))).toBe(
      'Today: Fitness 54 · Fatigue 61 · Form \u22127'
    )
  })
})
