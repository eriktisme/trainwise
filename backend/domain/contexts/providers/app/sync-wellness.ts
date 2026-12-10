import type { ProviderWellnessDay } from '@/domain/contexts/wellness'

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

export interface IntervalsWellnessApi {
  /** Every day of wellness from `oldest`, the Athlete's local date, to today, in one request. */
  readonly listWellness: (request: {
    readonly accessToken: string
    readonly providerAthleteId: string
    readonly oldest: string
  }) => Promise<IntervalsAnswer<IntervalsWellness[]>>
}

export interface SyncWellnessPorts extends AskIntervalsPorts {
  readonly intervals: IntervalsWellnessApi
  /**
   * Stores, as the Athlete, in one transaction of its own, only while the
   * Connection made at `connectedAt` still stands, so a reconnect to another
   * account in between changes nothing.
   */
  readonly write: (
    connectedAt: Date,
    from: string,
    days: readonly ProviderWellnessDay[]
  ) => Promise<void>
}

/** What became of a Sync of wellness; only `synced` changed anything, and only `unavailable` is worth trying again. */
export type SyncingWellness =
  | { readonly outcome: 'synced' }
  | Exclude<Asking<unknown>, { readonly outcome: 'answered' }>

/** How far back the Import reads wellness, in days: ten years, still one request, since the list has no limit or pages. */
export const WELLNESS_HISTORY_DAYS = 10 * 366

/** How far back a webhook and the nightly pass read, in days: past any webhook Intervals.icu gave up retrying, and any day the Athlete corrected by hand. */
export const RECENT_WELLNESS_DAYS = 14

const DAY_MS = 24 * 60 * 60 * 1000

/*
 * Brings the Athlete's wellness of the last `days` days in from Intervals.icu,
 * in one request, as their own token reads it: each value stored, a
 * corrected one replaced, and one Intervals.icu no longer holds removed.
 */
export const syncWellness = async (
  ports: SyncWellnessPorts,
  days: number
): Promise<SyncingWellness> => {
  // A day early, since Intervals.icu reads it as the Athlete's local date.
  const oldest = new Date(ports.now() - (days + 1) * DAY_MS)
    .toISOString()
    .slice(0, 10)
  const asked = await askIntervals(
    ports,
    (accessToken, providerAthleteId) =>
      ports.intervals.listWellness({ accessToken, providerAthleteId, oldest }),
    // The list is of the Athlete's own account, so a refusal of it is the account's.
    { accountLevel: true }
  )
  if (asked.outcome !== 'answered') return asked
  await ports.write(
    asked.connection.connectedAt,
    oldest,
    asked.value.map(wellnessFromIntervals)
  )
  return { outcome: 'synced' }
}
