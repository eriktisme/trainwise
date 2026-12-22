import { z } from 'zod'

import {
  BEST_EFFORT_METERS,
  POWER_CURVE_SECONDS,
} from '@/domain/contexts/training'
import { errorIdentity } from '@repo/contracts'
import { log } from '@/domain/platform/log'

import type { IntervalsAnswer } from '../app/ask-intervals'
import type { IntervalsActivitiesApi } from '../app/import'
import type { IntervalsMeasuresApi } from '../app/measure-activities'
import { retryAfterMs } from '../domain/budget'
import { INTERVALS_ACTIVITY_FIELDS } from '../domain/import'
import { MEASURED_STREAMS } from '../domain/measures'
import { UnknownShape } from './unknown-shape'

const TIMEOUT_MS = 10_000
const DAY_MS = 24 * 60 * 60 * 1000

// Intervals.icu answers null for a value it has none of, such as power on a run without a power meter, so null reads as left out.
const optional = <T extends z.ZodType>(field: T) =>
  field.nullish().transform((value) => value ?? undefined)

// Loose on purpose: a field Intervals.icu leaves out, or a new one, must not fail the page.
const ListedActivity = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  start_date: optional(z.string()),
  start_date_local: optional(z.string()),
  type: optional(z.string()),
  name: optional(z.string()),
  moving_time: optional(z.number()),
  elapsed_time: optional(z.number()),
  distance: optional(z.number()),
  average_heartrate: optional(z.number()),
  icu_average_watts: optional(z.number()),
  icu_training_load: optional(z.number()),
  total_elevation_gain: optional(z.number()),
  device_name: optional(z.string()),
  // Only the check for missed webhooks reads it, so an odd value blinds that check and fails nothing else.
  created: z.string().optional().catch(undefined),
  source: optional(z.string()),
  // An odd value only loses what it says, never the page.
  race: z.boolean().optional().catch(undefined),
  // Odd zones only lose the Activity's time in zones, never the page.
  icu_hr_zone_times: z.array(z.number()).optional().catch(undefined),
  icu_hr_zones: z.array(z.number()).optional().catch(undefined),
  lthr: z.number().optional().catch(undefined),
  pace_zone_times: z.array(z.number()).optional().catch(undefined),
  pace_zones: z.array(z.number()).optional().catch(undefined),
  icu_zone_times: z
    .array(z.object({ id: z.string().optional(), secs: z.number().optional() }))
    .optional()
    .catch(undefined),
  icu_power_zones: z.array(z.number()).optional().catch(undefined),
  _note: optional(z.string()),
})

const Page = z.array(ListedActivity)

const Interval = z.object({
  type: optional(z.string()),
  moving_time: optional(z.number()),
  elapsed_time: optional(z.number()),
  distance: optional(z.number()),
  average_watts: optional(z.number()),
  average_heartrate: optional(z.number()),
  training_load: optional(z.number()),
})

const FetchedActivity = ListedActivity.extend({
  icu_intervals: optional(z.array(Interval)),
})

/** Lists an Athlete's Activities at Intervals.icu, newest first, with only the fields the Import keeps. */
export const httpIntervalsActivities = (
  url: string,
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now
): IntervalsActivitiesApi => {
  if (url === '')
    throw new Error('Intervals.icu is not configured for this Worker.')
  return {
    listActivities: async ({
      accessToken,
      providerAthleteId,
      oldest = '1970-01-01',
      newest,
      limit,
    }) => {
      const at = new URL(
        `/api/v1/athlete/${encodeURIComponent(providerAthleteId)}/activities`,
        url
      )
      at.search = new URLSearchParams({
        oldest,
        ...(newest === null ? {} : { newest }),
        limit: String(limit),
        fields: INTERVALS_ACTIVITY_FIELDS.join(','),
      }).toString()
      let response: Response
      try {
        response = await fetcher(at, {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
      } catch {
        return { outcome: 'unavailable' }
      }
      if (response.status === 429)
        return {
          outcome: 'rate limited',
          retryAfterMs: retryAfterMs(
            response.headers.get('Retry-After'),
            now()
          ),
        }
      if (response.status === 401 || response.status === 403)
        return { outcome: 'refused' }
      if (!response.ok) return { outcome: 'unavailable' }
      const body = Page.safeParse(await response.json().catch(() => null))
      if (!body.success)
        throw new UnknownShape('intervals.activities', body.error)
      return { outcome: 'page', activities: body.data }
    },
    activity: async ({ accessToken, activityId }) => {
      let response: Response
      try {
        response = await fetcher(
          // Its intervals come in the same request, so comparing it step by step costs nothing more.
          new URL(
            `/api/v1/activity/${encodeURIComponent(activityId)}?intervals=true`,
            url
          ),
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
              Accept: 'application/json',
            },
            signal: AbortSignal.timeout(TIMEOUT_MS),
          }
        )
      } catch {
        return { outcome: 'unavailable' }
      }
      if (response.status === 429)
        return {
          outcome: 'rate limited',
          retryAfterMs: retryAfterMs(
            response.headers.get('Retry-After'),
            now()
          ),
        }
      if (response.status === 401) return { outcome: 'refused' }
      // The token works but this Activity is not the Athlete's to read; askIntervals never loses the Connection over it.
      if (response.status === 403) return { outcome: 'forbidden' }
      // Deleted at Intervals.icu, or never there.
      if (response.status === 404) return { outcome: 'answered', value: null }
      if (!response.ok) return { outcome: 'unavailable' }
      const body = FetchedActivity.safeParse(
        await response.json().catch(() => null)
      )
      if (!body.success)
        throw new UnknownShape('intervals.activity', body.error)
      return { outcome: 'answered', value: body.data }
    },
  }
}

// Loose on purpose, as for a list: a curve Intervals.icu could not work out comes without its watts.
const PowerCurves = z.object({
  secs: z.array(z.number()).nullish(),
  curves: z
    .array(
      z.object({
        id: z.union([z.string(), z.number()]).transform(String),
        watts: z.array(z.number().nullable()).nullish(),
      })
    )
    .nullish(),
})

// Intervals.icu documents no answer for pace curves; this is the shape a real one had (#442), `{ distances, gap, curves: [{ id, start_date_local, weight, secs }] }`, each curve's `secs` the best time for each distance it covered, in the order asked, stopping at the first it did not.
const PaceCurves = z.object({
  distances: z.array(z.number()).nullish(),
  curves: z.array(
    z.object({
      id: z.union([z.string(), z.number()]).transform(String),
      secs: z.array(z.number().nullable()).nullish(),
    })
  ),
})

// Each curve's values paired with what was asked, keeping only those held: a zero or a null was not.
const curvesOf = <T>(
  asked: readonly number[],
  curves: readonly { id: string; values: readonly (number | null)[] }[],
  point: (asked: number, value: number) => T
): ReadonlyMap<string, T[]> =>
  new Map(
    curves.flatMap(({ id, values }) => {
      const points = asked.flatMap((each, index) => {
        const value = values[index]
        return typeof value === 'number' && value > 0
          ? [point(each, value)]
          : []
      })
      return points.length === 0 ? [] : [[id, points] as const]
    })
  )

const Streams = z.array(
  z.object({
    type: z.string(),
    data: z.array(z.number().nullable()).nullish(),
  })
)

/*
 * What measuring asks Intervals.icu besides a list: power and pace curves
 * across Activities, and one Activity's streams. `.json` is our reading of the
 * document, which names `{ext}` and says only that `.csv` gives CSV.
 */
export const httpIntervalsMeasures = (
  url: string,
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now
): IntervalsMeasuresApi => {
  if (url === '')
    throw new Error('Intervals.icu is not configured for this Worker.')
  const get = async <T>(
    at: URL,
    accessToken: string,
    read: (body: unknown) => T,
    // Logged under this event, any refusal answers null, never losing the Connection or waiting for an answer that never comes.
    { refusedAs }: { readonly refusedAs?: string } = {}
  ): Promise<IntervalsAnswer<T | null>> => {
    let response: Response
    try {
      response = await fetcher(at, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch {
      return { outcome: 'unavailable' }
    }
    if (response.status === 429)
      return {
        outcome: 'rate limited',
        retryAfterMs: retryAfterMs(response.headers.get('Retry-After'), now()),
      }
    if (refusedAs !== undefined && !response.ok && response.status < 500) {
      log({ service: 'jobs', event: refusedAs, status: response.status })
      return { outcome: 'answered', value: null }
    }
    if (response.status === 401) return { outcome: 'refused' }
    if (response.status === 403) return { outcome: 'forbidden' }
    if (response.status === 404) return { outcome: 'answered', value: null }
    if (!response.ok) return { outcome: 'unavailable' }
    return {
      outcome: 'answered',
      value: read(await response.json().catch(() => null)),
    }
  }
  return {
    powerCurves: async ({ accessToken, providerAthleteId, oldest, newest }) => {
      // One request answers every ride of the days asked, which is what keeps measuring a whole history cheap.
      const at = new URL(
        `/api/v1/athlete/${encodeURIComponent(providerAthleteId)}/activity-power-curves.json`,
        url
      )
      at.search = new URLSearchParams({
        oldest,
        newest,
        type: 'Ride',
        secs: POWER_CURVE_SECONDS.join(','),
      }).toString()
      const answer = await get(at, accessToken, (body) => {
        const parsed = PowerCurves.safeParse(body)
        if (!parsed.success)
          throw new UnknownShape('intervals.power-curves', parsed.error)
        return curvesOf(
          parsed.data.secs ?? POWER_CURVE_SECONDS,
          (parsed.data.curves ?? []).map(({ id, watts }) => ({
            id,
            values: watts ?? [],
          })),
          (seconds, watts) => ({ seconds, watts: Math.round(watts) })
        )
      })
      return answer.outcome === 'answered'
        ? { outcome: 'answered', value: answer.value ?? new Map() }
        : answer
    },
    paceCurves: async ({ accessToken, providerAthleteId, oldest, newest }) => {
      const at = new URL(
        `/api/v1/athlete/${encodeURIComponent(providerAthleteId)}/activity-pace-curves.json`,
        url
      )
      const lastDay = Date.parse(`${newest.slice(0, 10)}T00:00:00Z`)
      at.search = new URLSearchParams({
        // Refused with a 422 without both, as calls by hand showed (#442). It takes only days; a day as `newest` may be read as its midnight, so the day after keeps the last day's runs in.
        oldest: oldest.slice(0, 10),
        newest: new Date(lastDay + DAY_MS).toISOString().slice(0, 10),
        type: 'Run',
        distances: BEST_EFFORT_METERS.join(','),
      }).toString()
      const answer = await get(
        at,
        accessToken,
        (body) => {
          const parsed = PaceCurves.safeParse(body)
          // An answer in another shape finds no Best Efforts rather than failing the rest of what was measured.
          if (!parsed.success) {
            log({
              service: 'jobs',
              event: 'pace curves unread',
              reason: errorIdentity(
                new UnknownShape('intervals.pace-curves', parsed.error)
              ),
            })
            return null
          }
          return curvesOf(
            parsed.data.distances ?? BEST_EFFORT_METERS,
            parsed.data.curves.map(({ id, secs }) => ({
              id,
              values: secs ?? [],
            })),
            (meters, seconds) => ({ meters, seconds })
          )
        },
        { refusedAs: 'pace curves refused' }
      )
      return answer
    },
    streams: ({ accessToken, activityId }) => {
      const at = new URL(
        `/api/v1/activity/${encodeURIComponent(activityId)}/streams.json`,
        url
      )
      at.search = new URLSearchParams({
        types: MEASURED_STREAMS.join(','),
      }).toString()
      return get(at, accessToken, (body) => {
        const parsed = Streams.safeParse(body)
        if (!parsed.success)
          throw new UnknownShape('intervals.streams', parsed.error)
        return Object.fromEntries(
          parsed.data.flatMap((stream) =>
            (MEASURED_STREAMS as readonly string[]).includes(stream.type) &&
            stream.data !== null &&
            stream.data !== undefined
              ? [[stream.type, stream.data]]
              : []
          )
        )
      })
    },
  }
}
