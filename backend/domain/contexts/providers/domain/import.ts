import type { ProviderActivity, Sport } from '@/domain/contexts/training'

import type { Provider } from './connection'

export const IMPORT_STATUSES = ['running', 'done', 'failed'] as const

export type ImportStatus = (typeof IMPORT_STATUSES)[number]

/** How far the first full copy of an Athlete's history from a Provider has got. */
export interface Import {
  readonly provider: Provider
  /** The Connection it runs for; connecting again starts a new Import in its place. */
  readonly connectedAt: Date
  readonly status: ImportStatus
  /** Activities brought in so far, whether new or already stored. */
  readonly activities: number
  readonly finishedAt: Date | null
}

/** An Activity as Intervals.icu lists it, with only the fields the Import asks for. */
export interface IntervalsActivity {
  readonly id: string
  readonly start_date?: string
  /** The Athlete's local time, which the list's `newest` is written in. */
  readonly start_date_local?: string
  readonly type?: string
  readonly name?: string
  readonly moving_time?: number
  readonly elapsed_time?: number
  readonly distance?: number
  readonly average_heartrate?: number
  readonly icu_average_watts?: number
  readonly icu_training_load?: number
}

/** The fields the Import asks for, so a page of 500 is about 100 KB rather than megabytes. */
export const INTERVALS_ACTIVITY_FIELDS: readonly (keyof IntervalsActivity)[] = [
  'id',
  'start_date',
  'start_date_local',
  'type',
  'name',
  'moving_time',
  'elapsed_time',
  'distance',
  'average_heartrate',
  'icu_average_watts',
  'icu_training_load',
]

// Intervals.icu's activity types for each Sport TrainWise knows; anything else, such as a swim, waits for its Sport.
const SPORT_OF: Readonly<Record<string, Sport>> = {
  Run: 'running',
  TrailRun: 'running',
  VirtualRun: 'running',
  Ride: 'cycling',
  VirtualRide: 'cycling',
  GravelRide: 'cycling',
  MountainBikeRide: 'cycling',
  EBikeRide: 'cycling',
  EMountainBikeRide: 'cycling',
  TrackRide: 'cycling',
  Velomobile: 'cycling',
  WeightTraining: 'strength',
  Yoga: 'mobility',
  Pilates: 'mobility',
}

const measured = (value: number | undefined): number | null =>
  value === undefined || !(value > 0) ? null : Math.round(value)

/**
 * An Intervals.icu Activity as TrainWise keeps it, or undefined for one it
 * cannot: a Sport it does not know yet, or one Intervals.icu lists without its
 * data, as it does for Activities it got from Strava.
 */
export const activityFromIntervals = (
  listed: IntervalsActivity
): ProviderActivity | undefined => {
  const sport = Object.hasOwn(SPORT_OF, listed.type ?? '')
    ? SPORT_OF[listed.type ?? '']
    : undefined
  const startedAt =
    listed.start_date === undefined ? undefined : new Date(listed.start_date)
  const duration = measured(listed.moving_time) ?? measured(listed.elapsed_time)
  if (
    sport === undefined ||
    startedAt === undefined ||
    Number.isNaN(startedAt.getTime()) ||
    duration === null
  )
    return undefined
  return {
    providerActivityId: listed.id,
    sport,
    name: listed.name?.trim() || listed.type || sport,
    startedAt,
    durationSeconds: duration,
    distanceMeters: measured(listed.distance),
    averageHeartRate: measured(listed.average_heartrate),
    averagePower: measured(listed.icu_average_watts),
    // Intervals.icu leaves it out when it cannot work one out, which counts as no load.
    trainingLoad: Math.max(0, Math.round(listed.icu_training_load ?? 0)),
  }
}

/** The most Activities one request asks for. */
export const PAGE_SIZE = 500

/**
 * Where the next page starts. Intervals.icu lists newest first, between two
 * local times, both included, so the next page ends at the oldest start of
 * this one and skips the Activities already seen at that very time.
 */
export interface PageCursor {
  /** The latest local start time the page may hold, or null for now. */
  readonly newest: string | null
  readonly seen: readonly string[]
}

export const FIRST_PAGE: PageCursor = { newest: null, seen: [] }

/** The page's Activities not yet seen, and where the next page starts, or null when this was the last. */
export const turnPage = (
  cursor: PageCursor,
  page: readonly IntervalsActivity[]
): {
  readonly fresh: readonly IntervalsActivity[]
  readonly next: PageCursor | null
} => {
  const seen = new Set(cursor.seen)
  const fresh = page.filter((activity) => !seen.has(activity.id))
  // The earliest start, rather than the last one listed, so the order within a page cannot lose an Activity.
  const oldest = page
    .map((activity) => activity.start_date_local)
    .filter((at) => at !== undefined)
    .toSorted()
    .at(0)
  // A short page is the last; so is a full one with nothing new, which would otherwise repeat forever.
  if (page.length < PAGE_SIZE || fresh.length === 0 || oldest === undefined)
    return { fresh, next: null }
  const atOldest = page
    .filter((activity) => activity.start_date_local === oldest)
    .map((activity) => activity.id)
  return {
    fresh,
    next: {
      newest: oldest,
      seen: oldest === cursor.newest ? [...cursor.seen, ...atOldest] : atOldest,
    },
  }
}
