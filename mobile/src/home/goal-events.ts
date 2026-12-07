import type { Priority } from '@repo/contracts'

import { dayOf } from '@/goal-events/form'

/** The most Goal Events Home lists; the rest are a tap away, on the list. */
export const HOME_GOAL_EVENTS = 3

export interface HomeGoalEvent {
  readonly id: string
  readonly name: string
  readonly priority: Priority
  /** How far off it is, such as "in 12 weeks". */
  readonly when: string
}

// Calendar days, counted in UTC from each local date, so a clock change never makes a day 23 or 25 hours.
const daysUntil = (day: Date, today: Date) =>
  Math.round(
    (Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) -
      Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
      86_400_000
  )

/** "today", "tomorrow", "in 9 days", "in 12 weeks", or "in 14 months" from a year away. */
export const untilDay = (day: Date, today: Date): string => {
  const days = daysUntil(day, today)
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days < 14) return `in ${days} days`
  if (days < 365) return `in ${Math.floor(days / 7)} weeks`
  return `in ${Math.floor(days / 30.44)} months`
}

/** The Goal Events still ahead, soonest first, at most `HOME_GOAL_EVENTS` of them, as Home lists them. */
export const upcomingGoalEvents = (
  events: readonly {
    readonly id: string
    readonly name: string
    readonly date: string
    readonly priority: Priority
  }[],
  today: Date
): readonly HomeGoalEvent[] =>
  events
    .filter(({ date }) => daysUntil(dayOf(date), today) >= 0)
    .slice(0, HOME_GOAL_EVENTS)
    .map(({ id, name, date, priority }) => ({
      id,
      name,
      priority,
      when: untilDay(dayOf(date), today),
    }))
