import type {
  ActivityInterval,
  ProviderActivity,
  Sport,
} from '@/domain/contexts/training'

import type { Provider } from './connection'
import { timeInZonesOf } from './time-in-zones'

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
  /** Pages counted in so far, so a page retried after it was counted is not counted twice. */
  readonly pages: number
  /** When it started or last counted a page in, so one that stopped moving can be called failed. */
  readonly advancedAt: Date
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
  /** Metres climbed, as Intervals.icu worked them out, corrected for elevation where the Athlete asked it to. */
  readonly total_elevation_gain?: number
  /** The device that recorded it, such as "Garmin Forerunner 965". */
  readonly device_name?: string
  /** When Intervals.icu got it, such as from the watch, which is when it sends its webhook. */
  readonly created?: string
  /** STRAVA for an Activity Intervals.icu got from Strava, which its API lists as an empty stub. */
  readonly source?: string
  /** Whether the Athlete marked it a race there. */
  readonly race?: boolean
  /** Seconds in each heart-rate Zone, whose ceilings in beats per minute are `icu_hr_zones`, set from `lthr`. */
  readonly icu_hr_zone_times?: readonly number[]
  readonly icu_hr_zones?: readonly number[]
  readonly lthr?: number
  /** Seconds in each pace Zone, whose ceilings in percent of the threshold pace are `pace_zones`. */
  readonly pace_zone_times?: readonly number[]
  readonly pace_zones?: readonly number[]
  /** Seconds in each power Zone, by its ID, such as Z1, whose ceilings in percent of the FTP are `icu_power_zones`. */
  readonly icu_zone_times?: readonly {
    readonly id?: string
    readonly secs?: number
  }[]
  readonly icu_power_zones?: readonly number[]
  readonly _note?: string
  /** Only when one Activity is asked for with its intervals; a list never carries them. */
  readonly icu_intervals?: readonly IntervalsInterval[]
}

/** One part of an Activity as Intervals.icu tells them apart, with only the fields TrainWise keeps. */
export interface IntervalsInterval {
  readonly type?: string
  readonly moving_time?: number
  readonly elapsed_time?: number
  readonly distance?: number
  readonly average_watts?: number
  readonly average_heartrate?: number
  readonly training_load?: number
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
  'total_elevation_gain',
  'device_name',
  'created',
  'source',
  'race',
  'icu_hr_zone_times',
  'icu_hr_zones',
  'lthr',
  'pace_zone_times',
  'pace_zones',
  'icu_zone_times',
  'icu_power_zones',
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

// Rounded before the check, so a reading that rounds to 0 is no reading rather than a 0 the contract refuses.
const measured = (value: number | undefined): number | null => {
  const rounded = value === undefined ? Number.NaN : Math.round(value)
  return rounded > 0 ? rounded : null
}

const intervalOf = (part: IntervalsInterval): ActivityInterval | undefined => {
  const seconds = measured(part.moving_time) ?? measured(part.elapsed_time)
  if (seconds === null) return undefined
  return {
    kind: part.type === 'WORK' ? 'work' : 'recovery',
    seconds,
    distanceMeters: measured(part.distance),
    averageHeartRate: measured(part.average_heartrate),
    averagePower: measured(part.average_watts),
    trainingLoad:
      part.training_load === undefined
        ? null
        : Math.max(0, Math.round(part.training_load)),
  }
}

// None told apart is no intervals, so fetching an Activity that has none changes nothing stored.
const intervalsOf = (
  parts: readonly IntervalsInterval[] | undefined
): ActivityInterval[] | null => {
  const kept = (parts ?? []).flatMap((part) => intervalOf(part) ?? [])
  return kept.length === 0 ? null : kept
}

// Intervals.icu writes the Athlete's local time without a zone, so its first ten characters are their day.
const localDayOf = (local: string | undefined): string | null =>
  local !== undefined && /^\d{4}-\d{2}-\d{2}/.test(local)
    ? local.slice(0, 10)
    : null

// Intervals.icu's API lists an Activity it got from Strava as a stub without its data, which Strava's terms require; it is told by these marks, never by what is missing.
export const isStravaStub = (listed: IntervalsActivity): boolean =>
  listed.source === 'STRAVA' ||
  // oxlint-disable-next-line no-underscore-dangle -- Intervals.icu names the field; its value, not its key, marks a stub, since null reads as left out.
  listed._note !== undefined

/**
 * An Intervals.icu Activity as TrainWise keeps it, or undefined for one it
 * cannot: a Strava stub, or a Sport it does not know yet.
 */
export const activityFromIntervals = (
  listed: IntervalsActivity
): ProviderActivity | undefined => {
  if (isStravaStub(listed)) return undefined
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
    elevationGainMeters: measured(listed.total_elevation_gain),
    deviceName: deviceNameOf(listed.device_name),
    race: listed.race ?? null,
    startedOn: localDayOf(listed.start_date_local),
    intervals: intervalsOf(listed.icu_intervals),
    timeInZones: timeInZonesOf(listed, sport),
  }
}

// Kept short, so a strange device name never fills a row.
const DEVICE_NAME_LENGTH = 80

/** The device's name as the Athlete would read it, or null when Intervals.icu gave none. */
export const deviceNameOf = (name: string | undefined): string | null => {
  const trimmed = name?.trim().slice(0, DEVICE_NAME_LENGTH) ?? ''
  return trimmed === '' ? null : trimmed
}

/** How many metres an Activity climbed, or null when none was recorded. */
export const elevationGainOf = (listed: IntervalsActivity): number | null =>
  measured(listed.total_elevation_gain)

/** The most Activities one request asks for: 5 years of training twice a day, about 3,650, take 8. */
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

/** A page the Import cannot page on from, which asking again would not change. */
export class UnreadablePage extends Error {
  constructor(reason: string) {
    super(`A page of Activities from Intervals.icu ${reason}.`)
    this.name = 'UnreadablePage'
  }
}

/**
 * The page's Activities not yet seen, and where the next page starts, or null
 * when this was the last. Throws UnreadablePage for a page that is not newest
 * first by local start time, which the paging relies on, or a full page with
 * no local start time to page on from. Intervals.icu's API docs,
 * https://intervals.icu/api/v1/docs, say `listActivities` answers "in desc
 * date order", by local time, so a trip to another time zone can list one out
 * of UTC order but never out of this one.
 */
export const turnPage = (
  cursor: PageCursor,
  page: readonly IntervalsActivity[]
): {
  readonly fresh: readonly IntervalsActivity[]
  readonly next: PageCursor | null
} => {
  const times = page
    .map((activity) => activity.start_date_local)
    .filter((at) => at !== undefined)
  if (times.some((at, index) => index > 0 && at > (times[index - 1] ?? at)))
    throw new UnreadablePage('is not newest first')
  const seen = new Set(cursor.seen)
  const fresh = page.filter((activity) => !seen.has(activity.id))
  // A short page is the last; so is a full one with nothing new, which would otherwise repeat forever.
  if (page.length < PAGE_SIZE || fresh.length === 0)
    return { fresh, next: null }
  const oldest = times.at(-1)
  if (oldest === undefined) throw new UnreadablePage('has no start time')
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
