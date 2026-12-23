import type { Flag } from '@repo/contracts'

import type { Condition } from '@/condition/condition'
import { formBand, type FormBand, shownForm } from '@/condition/describe'
import { LOADS_PENDING } from '@/condition/training'
import { clockFor, formatTime, rowLine } from '@/forecast/describe'
import type { ForecastState } from '@/forecast/rows'
import { formatChange } from '@/format/format'

/** Progress's sections in the one order its index lists them, which never changes by itself and cannot be rearranged, since movable cards drew the most complaints in other apps. */
export const SECTIONS = [
  'forecasts',
  'what-to-work-on',
  'bests',
  'getting-fitter',
  'easy-and-hard',
  'fitness-and-fatigue',
] as const

export type Section = (typeof SECTIONS)[number]

/** A section new to Progress waits behind its own flag, so it can be judged and removed on its own. */
export const SECTION_FLAGS: Partial<Record<Section, Flag>> = {
  'what-to-work-on': 'progress-what-to-work-on',
  bests: 'progress-bests',
  'getting-fitter': 'progress-getting-fitter',
  'easy-and-hard': 'progress-easy-and-hard',
}

/** A section's row: its one line with the latest number, which only a section with data has. */
export interface SectionRow {
  readonly section: Section
  readonly line: string
}

/** The rows the index lists, in the fixed order: each section with data whose flag, where it has one, is on. */
export const shownSections = <R extends SectionRow>(
  rows: readonly (R | undefined)[],
  isOn: (flag: Flag) => boolean
): R[] =>
  SECTIONS.flatMap((section) => {
    const flag = SECTION_FLAGS[section]
    if (flag !== undefined && !isOn(flag)) return []
    const row = rows.find((each) => each?.section === section)
    return row === undefined ? [] : [row]
  })

interface UpcomingGoalEvent {
  readonly id: string
  readonly date: string
}

/** The Goal Event still ahead that comes first. */
export const nextGoalEvent = <E extends UpcomingGoalEvent>(
  events: readonly E[],
  today: string
): E | undefined =>
  events
    .filter(({ date }) => date >= today)
    .reduce<E | undefined>(
      (first, event) =>
        first === undefined || event.date < first.date ? event : first,
      undefined
    )

const OUTLOOK_WORDS: Partial<Record<string, string>> = {
  likely: 'Target likely',
  possible: 'Target possible',
  unlikely: 'Target out of reach for now',
}

/**
 * The Forecasts row's line, for the next Goal Event: about its likely time
 * on the day and how its Target looks, or why there is no range yet; none
 * without a Goal Event ahead.
 */
export const forecastsLine = (
  events: readonly UpcomingGoalEvent[],
  forecasts: ReadonlyMap<string, ForecastState>,
  today: string
): string | undefined => {
  const next = nextGoalEvent(events, today)
  if (next === undefined) return undefined
  const forecast = forecasts.get(next.id)
  if (forecast === undefined || forecast === 'changed')
    return rowLine(forecast).value
  const range = forecast.onTheDay
  if (range === null) return rowLine(forecast).value
  const clock = clockFor([range.fastestSeconds, range.slowestSeconds])
  const target = forecast.targets.find(({ which }) => which !== 'stretch')
  const outlook =
    target === undefined ? undefined : OUTLOOK_WORDS[target.outlook]
  const likely = `Forecast about ${formatTime(range.likelySeconds, clock)}`
  return outlook === undefined ? likely : `${likely}, ${outlook}`
}

const FORM_WORDS: Record<FormBand, string> = {
  transition: 'well rested',
  fresh: 'fresh',
  'grey zone': 'holding',
  optimal: 'building',
  'high risk': 'needs rest',
}

/** The Fitness and fatigue row's line: today's Form and what it means, or that the loads are still coming; none before the first Activity. */
export const fitnessLine = (
  days: readonly Condition[] | undefined
): string | undefined => {
  if (days === undefined) return LOADS_PENDING
  const today = days.at(-1)
  if (today === undefined) return undefined
  return `Form ${formatChange(shownForm(today))}, ${FORM_WORDS[formBand(today)]}`
}
