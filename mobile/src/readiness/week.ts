import type { ReadinessPart, WellnessDay } from '@repo/contracts'

import type { Condition } from '@/condition/condition'
import { formatDay, formatRecentDay } from '@/format/format'
import { dateOf, dayOf } from '@/plan/days'

import { formatPartValue, type PartName } from './describe'

export const WEEK_DAYS = 7

export interface WeekDay {
  /** YYYY-MM-DD. */
  readonly day: string
  /** "Today", "Yesterday" or the weekday. */
  readonly label: string
  /** "Mon", for the chart's axis. */
  readonly short: string
  /** The value to draw, or undefined for a day with none or one no body produces. */
  readonly value?: number
  /** The value in words, "No value", or the value with "left out". */
  readonly shown: string
}

/** The 7 days up to Readiness's day, oldest first. */
export const weekOf = (day: string): string[] => {
  const end = dateOf(day)
  return Array.from({ length: WEEK_DAYS }, (_, index) =>
    dayOf(
      new Date(
        end.getFullYear(),
        end.getMonth(),
        end.getDate() - (WEEK_DAYS - 1 - index)
      )
    )
  )
}

const label = (day: string, today: string) =>
  formatRecentDay(dateOf(day), dateOf(today))

// "Sun 6 Dec" begins with the short weekday.
const short = (day: string) => formatDay(dateOf(day)).split(' ')[0] ?? ''

const named = (day: string, today: string) => ({
  day,
  label: label(day, today),
  short: short(day),
})

/**
 * A Wellness part's week from the source Readiness read, so its values are
 * the ones its Usual Range is made of; empty for a part with no source.
 */
export const wellnessWeek = (
  part: ReadinessPart,
  name: PartName,
  wellness: readonly WellnessDay[],
  readinessDay: string,
  today: string
): WeekDay[] => {
  const { measure, provider } = part
  if (measure === null || provider === null) return []
  return weekOf(readinessDay).map((day) => {
    const found = wellness
      .find((each) => each.day === day)
      ?.values.find(
        (value) => value.measure === measure && value.provider === provider
      )
    if (found === undefined) return { ...named(day, today), shown: 'No value' }
    const shown = formatPartValue(name, found.value)
    return found.plausible
      ? { ...named(day, today), value: found.value, shown }
      : { ...named(day, today), shown: `${shown}, left out` }
  })
}

/**
 * Form as the Athlete woke each day of the week, which is Form at the end of
 * the day before, from the Activities on the phone, since the Update sends
 * Wellness but not Form.
 */
export const formWeek = (
  conditions: readonly Condition[] | undefined,
  readinessDay: string,
  today: string
): WeekDay[] => {
  if (conditions === undefined || conditions.length === 0) return []
  const byDay = new Map(conditions.map(({ day, form }) => [dayOf(day), form]))
  return weekOf(readinessDay).map((day) => {
    const woke = dateOf(day)
    const before = dayOf(
      new Date(woke.getFullYear(), woke.getMonth(), woke.getDate() - 1)
    )
    const form = byDay.get(before)
    return form === undefined
      ? { ...named(day, today), shown: 'No value' }
      : {
          ...named(day, today),
          value: form,
          shown: formatPartValue('form', form),
        }
  })
}
