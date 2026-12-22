import { formatChange, formatCount, formatDay } from '@/format/format'

import type { Condition } from './condition'

/** Form as the screen shows it: the shown Fitness minus the shown Fatigue, so the three numbers always add up. */
export const shownForm = ({ fitness, fatigue }: Condition): number =>
  Math.round(fitness) - Math.round(fatigue)

/** Form as a share of Fitness, in whole percent, as Intervals.icu shows it; 0 before there is any Fitness. */
export const formPercent = (condition: Condition): number => {
  const fitness = Math.round(condition.fitness)
  return fitness > 0 ? Math.round((100 * shownForm(condition)) / fitness) : 0
}

/**
 * Intervals.icu's zones of Form, from rested to overreaching. It publishes no
 * page of their bounds: the fresh and optimal bands and the -30% edge are as its
 * users and its developer give them at
 * https://forum.intervals.icu/t/zones-of-form-in-fitness-chart/3623, with
 * transition and grey zone the bands either side.
 */
export type FormBand =
  | 'transition'
  | 'fresh'
  | 'grey zone'
  | 'optimal'
  | 'high risk'

export const formBand = (condition: Condition): FormBand => {
  const percent = formPercent(condition)
  if (percent > 20) return 'transition'
  if (percent >= 5) return 'fresh'
  if (percent > -10) return 'grey zone'
  if (percent >= -30) return 'optimal'
  return 'high risk'
}

const FORM_MEANS: Record<FormBand, string> = {
  transition: 'you are well rested, and Fitness fades if this lasts.',
  fresh: 'you are fresh, as you want to be for a race.',
  'grey zone': 'training at this load keeps your Fitness where it is.',
  optimal: 'you are carrying the fatigue that builds Fitness.',
  'high risk': 'this much fatigue needs rest before it turns into Fitness.',
}

/**
 * The sentence under Home's tiles. It reads today so far, counting what is
 * done today, as Intervals.icu does, so a morning session shows at once.
 */
export const describeForm = (condition: Condition): string =>
  `So far today, Form is ${formatChange(formPercent(condition))}% of your Fitness: ${FORM_MEANS[formBand(condition)]}`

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
      detail: formBand(today),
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
  return `Fitness ${movement(first.fitness, last.fitness)} ${span}, and Form is ${formatChange(shownForm(last))}: ${formBand(last)}.`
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
  /** The highest Fatigue of the week up to this row's day, which a row a week would otherwise hide. */
  readonly peakFatigue: string
}

/** The chart as a table: one row a week, back from today, newest first. */
export const conditionRows = (
  shown: readonly Condition[]
): readonly ConditionRow[] => {
  const today = shown.at(-1)?.day
  const rows: ConditionRow[] = []
  // One Condition a day with no gaps, so seven back is a week back.
  for (let index = shown.length - 1; index >= 0; index -= 7) {
    const condition = shown[index]
    if (condition !== undefined)
      rows.push({
        day: formatDay(condition.day, today),
        fitness: formatCount(condition.fitness),
        fatigue: formatCount(condition.fatigue),
        form: formatChange(shownForm(condition)),
        peakFatigue: formatCount(
          Math.max(
            ...shown
              .slice(Math.max(0, index - 6), index + 1)
              .map(({ fatigue }) => fatigue)
          )
        ),
      })
  }
  return rows
}

/** What the Fitness and Fatigue chart reads out for the day pressed, or today, such as "Today: Fitness 54 · Fatigue 61 · Form −7". */
export const dayReadout = (condition: Condition, today: Date): string => {
  const isToday = condition.day.getTime() === today.getTime()
  return `${isToday ? 'Today' : formatDay(condition.day, today)}: Fitness ${formatCount(condition.fitness)} · Fatigue ${formatCount(condition.fatigue)} · Form ${formatChange(shownForm(condition))}`
}
