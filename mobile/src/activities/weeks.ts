import { formatDays, formatDuration } from '@/format/format'
import { addDays, dateOf, dayOf } from '@/plan/days'

/** One Monday-to-Sunday week of Activities, newest first, with its time trained. */
export interface ActivityWeek<A> {
  /** The Monday it starts on. */
  readonly monday: string
  /** "This week", or "7 to 13 December". */
  readonly label: string
  /** "5 h 21", every Activity's time added up. */
  readonly total: string
  readonly activities: readonly A[]
}

const mondayOf = (at: Date): string =>
  addDays(dayOf(at), -((at.getDay() + 6) % 7))

/** Activities, given newest first, grouped by the week each started in, in the phone's own calendar. */
export const activityWeeks = <
  A extends { readonly startedAt: Date; readonly durationSeconds: number },
>(
  activities: readonly A[],
  today: Date
): ActivityWeek<A>[] => {
  const thisWeek = mondayOf(today)
  const weeks = new Map<string, A[]>()
  for (const activity of activities) {
    const monday = mondayOf(activity.startedAt)
    weeks.set(monday, [...(weeks.get(monday) ?? []), activity])
  }
  // A Map keeps the order weeks were met in, which is newest first.
  return [...weeks.entries()].map(([monday, shown]) => ({
    monday,
    label:
      monday === thisWeek
        ? 'This week'
        : formatDays(dateOf(monday), dateOf(addDays(monday, 6)), today),
    total: formatDuration(
      shown.reduce((sum, { durationSeconds }) => sum + durationSeconds, 0)
    ),
    activities: shown,
  }))
}
