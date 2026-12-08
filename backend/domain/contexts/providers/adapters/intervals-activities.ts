import { z } from 'zod'

import type { IntervalsActivitiesApi } from '../app/import'
import { retryAfterMs } from '../domain/budget'
import { INTERVALS_ACTIVITY_FIELDS } from '../domain/import'

const TIMEOUT_MS = 10_000

// Loose on purpose: a field Intervals.icu leaves out, or a new one, must not fail the page.
const ListedActivity = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  start_date: z.string().optional(),
  start_date_local: z.string().optional(),
  type: z.string().optional(),
  name: z.string().optional(),
  moving_time: z.number().optional(),
  elapsed_time: z.number().optional(),
  distance: z.number().optional(),
  average_heartrate: z.number().optional(),
  icu_average_watts: z.number().optional(),
  icu_training_load: z.number().optional(),
  source: z.string().optional(),
  _note: z.string().optional(),
})

const Page = z.array(ListedActivity)

const Interval = z.object({
  type: z.string().optional(),
  moving_time: z.number().optional(),
  elapsed_time: z.number().optional(),
  distance: z.number().optional(),
  average_watts: z.number().optional(),
  average_heartrate: z.number().optional(),
  training_load: z.number().optional(),
})

// Intervals.icu sends null for a list it has none of.
const FetchedActivity = ListedActivity.extend({
  icu_intervals: z
    .array(Interval)
    .nullish()
    .transform((parts) => parts ?? undefined),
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
        throw new Error(
          'Intervals.icu answered a page of Activities in an unknown shape.'
        )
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
        throw new Error(
          'Intervals.icu answered an Activity in an unknown shape.'
        )
      return { outcome: 'answered', value: body.data }
    },
  }
}
