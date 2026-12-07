import { formatCount } from '@/format/format'

/** Each year of Activities on the phone while the Import runs, newest last. */
export interface ArrivingYear {
  readonly year: number
  readonly count: number
  /** The oldest year so far, which the Import, going back in time, is still filling. */
  readonly arriving: boolean
}

export interface Arrival {
  /** Such as "601 so far": Intervals.icu gives no total to count towards. */
  readonly count: string
  readonly years: readonly ArrivingYear[]
  readonly caption: string
}

const span = (years: readonly ArrivingYear[]) => {
  const first = years[0]
  const last = years.at(-1)
  if (first === undefined || last === undefined) return ''
  return first.year === last.year
    ? `${first.year} is`
    : `${first.year} to ${last.year} are`
}

/**
 * Home's arriving state while the Import of the Athlete's history runs, or
 * nothing once it is done or failed. The Import brings the newest Activities
 * first, so every year after the oldest one on the phone is complete.
 */
export const describeArrival = (
  progress:
    | { readonly status: string; readonly activities: number }
    | undefined,
  startedAt: readonly Date[]
): Arrival | undefined => {
  if (progress?.status !== 'running') return undefined
  const counts = new Map<number, number>()
  for (const at of startedAt)
    counts.set(at.getFullYear(), (counts.get(at.getFullYear()) ?? 0) + 1)
  // In order without sorting, as Hermes has no toSorted.
  const known = [...counts.keys()]
  const oldestYear = Math.min(...known)
  const years = Array.from(
    { length: known.length === 0 ? 0 : Math.max(...known) - oldestYear + 1 },
    (_, index) => oldestYear + index
  )
    .filter((year) => counts.has(year))
    .map((year) => ({
      year,
      count: counts.get(year) ?? 0,
      arriving: year === oldestYear,
    }))
  const [oldest, ...complete] = years
  const caption =
    oldest === undefined
      ? 'Your Activities appear here as they arrive, newest first.'
      : complete.length === 0
        ? `${oldest.year} is arriving. Each bar is a year of Activities.`
        : `${span(complete)} in, ${oldest.year} is arriving. Each bar is a year of Activities.`
  return {
    count: `${formatCount(progress.activities)} so far`,
    years,
    caption,
  }
}
