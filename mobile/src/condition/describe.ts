import { formatChange, formatCount, formatDay } from '@/format/format'

import type { Condition } from './condition'

/** Form as the screen shows it: the shown Fitness minus the shown Fatigue, so the three numbers always add up. */
export const shownForm = ({ fitness, fatigue }: Condition): number =>
  Math.round(fitness) - Math.round(fatigue)

/** How Form reads in words, from fresh to very tired. */
export type FormBand =
  | 'fresh'
  | 'balanced'
  | 'slightly tired'
  | 'tired'
  | 'very tired'

// Bands of Form in Training Load points, as Intervals.icu draws them, narrowed around zero.
export const formBand = (form: number): FormBand => {
  const rounded = Math.round(form)
  if (rounded >= 5) return 'fresh'
  if (rounded > -5) return 'balanced'
  if (rounded > -15) return 'slightly tired'
  if (rounded > -30) return 'tired'
  return 'very tired'
}

const FORM_SENTENCES: Record<FormBand, string> = {
  fresh: 'Form is positive: you are fresh, as after a few easier days.',
  balanced: 'Form is close to zero: your Fitness and Fatigue are in balance.',
  'slightly tired':
    'Form is slightly negative: you are carrying some fatigue, which is normal while building.',
  tired:
    'Form is negative: you are carrying a lot of fatigue, which easier days let fade.',
  'very tired':
    'Form is far below zero: this much fatigue needs rest before it turns into fitness.',
}

/** The sentence under Home's Fitness, Fatigue and Form tiles. */
export const describeForm = (form: number): string =>
  FORM_SENTENCES[formBand(form)]

export interface Tile {
  readonly label: string
  readonly value: string
  readonly detail: string
}

const FITNESS_WEEKS = 4

const weeks = (count: number) => `${count} ${count === 1 ? 'week' : 'weeks'}`

/** Home's three tiles, from the days `conditionByDay` answers; none before the first Activity. */
export const conditionTiles = (
  days: readonly Condition[]
): readonly Tile[] | undefined => {
  const today = days.at(-1)
  const first = days[0]
  if (today === undefined || first === undefined) return undefined
  const back = Math.min(days.length - 1, FITNESS_WEEKS * 7)
  const earlier = days[days.length - 1 - back] ?? first
  const change = formatChange(today.fitness - earlier.fitness)
  const rise = change === '0' ? 'no change' : change
  return [
    {
      label: 'Fitness',
      value: formatCount(today.fitness),
      detail:
        back >= 7
          ? `${rise} in ${weeks(Math.floor(back / 7))}`
          : `${rise} since ${formatDay(first.day)}`,
    },
    {
      label: 'Fatigue',
      value: formatCount(today.fatigue),
      detail: 'last 7 days',
    },
    {
      label: 'Form',
      value: formatChange(shownForm(today)),
      detail: formBand(shownForm(today)),
    },
  ]
}

/**
 * The days from `start` to today, which a chart draws, or every day there is
 * when the first Activity came after `start`.
 */
export const daysSince = (
  days: readonly Condition[],
  start: Date
): readonly Condition[] => days.filter(({ day }) => day >= start)

/** "over 3 months", or "since Sun 6 Dec" when the Activities start later than the range. */
export const spanOf = (
  shown: readonly Condition[],
  start: Date,
  range: string
): string => {
  const first = shown[0]
  return first === undefined || first.day <= start
    ? `over ${range}`
    : `since ${formatDay(first.day)}`
}

const movement = (from: number, to: number) => {
  const [a, b] = [Math.round(from), Math.round(to)]
  if (a === b) return `held at ${formatCount(b)}`
  return `${b > a ? 'rose' : 'fell'} from ${formatCount(a)} to ${formatCount(b)}`
}

/** The sentence above the Fitness and Fatigue chart, such as "Fitness rose from 44 to 54 over 3 months, and Form is -7: slightly tired." */
export const describeTrend = (
  shown: readonly Condition[],
  span: string
): string | undefined => {
  const first = shown[0]
  const last = shown.at(-1)
  if (first === undefined || last === undefined) return undefined
  return `Fitness ${movement(first.fitness, last.fitness)} ${span}, and Form is ${formatChange(shownForm(last))}: ${formBand(shownForm(last))}.`
}

/** The chart's one line for VoiceOver, which reads it in place of the lines. */
export const trendChartLabel = (
  shown: readonly Condition[],
  span: string
): string => {
  const first = shown[0]
  const last = shown.at(-1)
  if (first === undefined || last === undefined)
    return 'Chart of Fitness and Fatigue, with nothing to show yet.'
  const from = (pick: (day: Condition) => number) =>
    `from ${formatCount(pick(first))} to ${formatCount(pick(last))}`
  return `Chart of Fitness and Fatigue ${span}: Fitness ${from((day) => day.fitness)}, Fatigue ${from((day) => day.fatigue)}.`
}

export interface ConditionRow {
  readonly day: string
  readonly fitness: string
  readonly fatigue: string
  readonly form: string
}

/** The chart as a table: one row a week, back from today, newest first. */
export const conditionRows = (
  shown: readonly Condition[]
): readonly ConditionRow[] => {
  const rows: ConditionRow[] = []
  // One Condition a day with no gaps, so seven back is a week back.
  for (let index = shown.length - 1; index >= 0; index -= 7) {
    const condition = shown[index]
    if (condition !== undefined)
      rows.push({
        day: formatDay(condition.day),
        fitness: formatCount(condition.fitness),
        fatigue: formatCount(condition.fatigue),
        form: formatChange(shownForm(condition)),
      })
  }
  return rows
}
