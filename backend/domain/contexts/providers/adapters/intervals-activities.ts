import { z } from 'zod'

import type { IntervalsAnswer } from '../app/ask-intervals'
import type { IntervalsActivitiesApi } from '../app/import'
import type { IntervalsMeasuresApi } from '../app/measure-activities'
import { retryAfterMs } from '../domain/budget'
import { INTERVALS_ACTIVITY_FIELDS } from '../domain/import'
import { PACE_STREAMS } from '../domain/measures'
import { UnknownShape } from './unknown-shape'

const TIMEOUT_MS = 10_000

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
  curves: z
    .array(
      z.object({
        id: z.union([z.string(), z.number()]).transform(String),
        watts: z.array(z.number().nullable()).nullish(),
      })
    )
    .nullish(),
})

const Streams = z.array(
  z.object({
    type: z.string(),
    data: z.array(z.number().nullable()).nullish(),
  })
)

const BEST_POWER_SECONDS = 20 * 60

/** What measuring asks Intervals.icu besides a list: best power across Activities, and one Activity's streams. */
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
    read: (body: unknown) => T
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
    bestPower: async ({ accessToken, providerAthleteId, oldest, newest }) => {
      // One request answers every ride of the days asked, which is what keeps measuring a whole history cheap.
      const at = new URL(
        `/api/v1/athlete/${encodeURIComponent(providerAthleteId)}/activity-power-curves.json`,
        url
      )
      at.search = new URLSearchParams({
        oldest,
        newest,
        type: 'Ride',
        secs: String(BEST_POWER_SECONDS),
      }).toString()
      const answer = await get(at, accessToken, (body) => {
        const parsed = PowerCurves.safeParse(body)
        if (!parsed.success)
          throw new UnknownShape('intervals.power-curves', parsed.error)
        return new Map(
          (parsed.data.curves ?? []).flatMap((curve) => {
            const watts = curve.watts?.[0]
            return typeof watts === 'number' && watts > 0
              ? [[curve.id, Math.round(watts)] as const]
              : []
          })
        )
      })
      return answer.outcome === 'answered'
        ? { outcome: 'answered', value: answer.value ?? new Map() }
        : answer
    },
    streams: ({ accessToken, activityId }) => {
      const at = new URL(
        `/api/v1/activity/${encodeURIComponent(activityId)}/streams.json`,
        url
      )
      at.search = new URLSearchParams({
        types: PACE_STREAMS.join(','),
      }).toString()
      return get(at, accessToken, (body) => {
        const parsed = Streams.safeParse(body)
        if (!parsed.success)
          throw new UnknownShape('intervals.streams', parsed.error)
        return Object.fromEntries(
          parsed.data.flatMap((stream) =>
            (PACE_STREAMS as readonly string[]).includes(stream.type) &&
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
