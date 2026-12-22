import type {
  ProviderWellnessDay,
  Recording,
  WellnessFetch,
  WellnessWindow,
} from '@/domain/contexts/wellness'

import {
  type IntervalsWellness,
  wellnessFromIntervals,
} from '../domain/wellness'
import {
  type AskIntervalsPorts,
  type Asking,
  askIntervals,
  type IntervalsAnswer,
} from './ask-intervals'
import { utcDayOf } from '@/domain/platform/time-zone'

export interface IntervalsWellnessApi {
  /** Every day of wellness from `oldest` to `newest`, both the Athlete's local dates and both included, in one request: `listWellnessRecords` at https://intervals.icu/api/v1/docs has no limit and no pages. */
  readonly listWellness: (request: {
    readonly accessToken: string
    readonly providerAthleteId: string
    readonly oldest: string
    readonly newest: string
  }) => Promise<IntervalsAnswer<IntervalsWellness[]>>
}

export interface SyncWellnessPorts extends AskIntervalsPorts {
  readonly intervals: IntervalsWellnessApi
  /**
   * Stores, as the Athlete, in one transaction of its own, only while the
   * Connection made at `connectedAt` still stands, so a reconnect to another
   * account in between changes nothing; `replaced` when it no longer does.
   */
  readonly write: (
    connectedAt: Date,
    fetch: WellnessFetch,
    days: readonly ProviderWellnessDay[]
  ) => Promise<Recording | { readonly outcome: 'replaced' }>
}

/** What became of a Sync of wellness; only `synced` changed anything, and only `unavailable` is worth trying again. */
export type SyncingWellness =
  | { readonly outcome: 'synced' }
  | Exclude<Asking<unknown>, { readonly outcome: 'answered' }>

const DAY_MS = 24 * 60 * 60 * 1000

/** How far back a webhook and the nightly pass read, in days: past any webhook Intervals.icu gave up retrying, and any day the Athlete corrected by hand. */
export const RECENT_WELLNESS_DAYS = 14

/** How far back the morning read looks, in days: last night, and a night or two a late watch sync filled in. */
export const MORNING_WELLNESS_DAYS = 3

/** The last `days` days up to today, a day wider at each end, since Intervals.icu reads both as the Athlete's local dates. */
export const recentWindow = (now: number, days: number): WellnessWindow => ({
  oldest: utcDayOf(now - (days + 1) * DAY_MS),
  newest: utcDayOf(now + DAY_MS),
})

/** How far back the Import reads wellness at most, in years, a year a request so no one answer is large. */
export const WELLNESS_HISTORY_YEARS = 10

const YEAR_MS = 365 * DAY_MS

/** The Import's first window: the year up to today, a day wider at the end. */
export const newestHistoryWindow = (now: number): WellnessWindow => ({
  oldest: utcDayOf(now + DAY_MS - YEAR_MS),
  newest: utcDayOf(now + DAY_MS),
})

/** The year before `window`, touching it but never overlapping. */
export const olderWindow = ({ oldest }: WellnessWindow): WellnessWindow => {
  const newest = Date.parse(oldest) - DAY_MS
  return { oldest: utcDayOf(newest - YEAR_MS), newest: utcDayOf(newest) }
}

/**
 * Whether the Import should read the year before `window` too: only when
 * its wellness reaches into the window's first month, since wellness that
 * starts later is taken as the Athlete's first device.
 */
export const reachesBack = (
  window: WellnessWindow,
  days: readonly ProviderWellnessDay[]
): boolean => {
  const firstMonthEnds = utcDayOf(Date.parse(window.oldest) + 31 * DAY_MS)
  return days.some(
    ({ day, measures }) =>
      day <= firstMonthEnds && Object.keys(measures).length > 0
  )
}

/** A window as a message carries it, so a later message for the same days covers an earlier one. */
export const windowKey = ({ oldest, newest }: WellnessWindow): string =>
  `${oldest}/${newest}`

export const windowOf = (key: unknown): WellnessWindow | undefined => {
  const [, oldest, newest] =
    /^(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})$/.exec(String(key)) ?? []
  return oldest === undefined || newest === undefined || oldest > newest
    ? undefined
    : { oldest, newest }
}

// A fetch beaten to the database by a later one asks again, since what it read may be older than what is stored.
const TRIES = 3

/*
 * Brings the Athlete's wellness of the days of `window` in from
 * Intervals.icu, in one request, as their own token reads it: each value
 * stored, a corrected one replaced, and one Intervals.icu no longer holds
 * removed, only inside the window.
 */
export const syncWellness = async (
  ports: SyncWellnessPorts,
  window: WellnessWindow
): Promise<SyncingWellness> => {
  for (let tries = 0; tries < TRIES; tries += 1) {
    let at = new Date(ports.now())
    const asked = await askIntervals(
      ports,
      (accessToken, providerAthleteId) => {
        // Taken once the budget let it go, as close as TrainWise can get to when Intervals.icu read it.
        at = new Date(ports.now())
        return ports.intervals.listWellness({
          accessToken,
          providerAthleteId,
          ...window,
        })
      },
      // The list is of the Athlete's own account, so a refusal of it is the account's.
      { accountLevel: true }
    )
    if (asked.outcome !== 'answered') return asked
    const written = await ports.write(
      asked.connection.connectedAt,
      { window, at },
      asked.value.map(wellnessFromIntervals)
    )
    if (written.outcome !== 'stale') return { outcome: 'synced' }
  }
  return { outcome: 'unavailable' }
}
