import { formatLongDay } from '@/format/format'
import { dateOf, daysBetween } from '@/plan/days'

/** How far off a Goal Event is: "Today", "Tomorrow", "4 days to go" in its Race Week, then "9 days", "16 weeks" or "14 months". */
export const countdown = (date: string, today: string): string => {
  const days = daysBetween(today, date)
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days <= 7) return `${days} days to go`
  if (days < 14) return `${days} days`
  if (days < 365) return `${Math.floor(days / 7)} weeks`
  // Rounded, so a year reads "12 months" after "52 weeks" rather than going back to 11.
  return `${Math.round(days / 30.44)} months`
}

/** The soonest Goal Event not yet passed, with "16 weeks · Sunday 11 April" under its name, or undefined with none ahead. */
export const nextGoalEvent = <
  E extends { readonly name: string; readonly date: string },
>(
  events: readonly E[],
  today: string
): { readonly event: E; readonly when: string } | undefined => {
  const event = events
    .filter(({ date }) => date >= today)
    .reduce<E | undefined>(
      (soonest, each) =>
        soonest === undefined || each.date < soonest.date ? each : soonest,
      undefined
    )
  if (event === undefined) return undefined
  // Within a year the weekday and month say which one it is, so the year is left out.
  const day =
    daysBetween(today, event.date) < 365
      ? formatLongDay(dateOf(event.date))
      : formatLongDay(dateOf(event.date), dateOf(today))
  return { event, when: `${countdown(event.date, today)} · ${day}` }
}
