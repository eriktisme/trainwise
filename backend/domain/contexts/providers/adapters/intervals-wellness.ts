import { z } from 'zod'

import type { IntervalsWellnessApi } from '../app/sync-wellness'
import { retryAfterMs } from '../domain/budget'
import { INTERVALS_WELLNESS_FIELDS } from '../domain/wellness'
import { UnknownShape } from './unknown-shape'

const TIMEOUT_MS = 10_000

const Value = z
  .number()
  .nullish()
  .transform((value) => value ?? undefined)

// Loose on purpose: a field Intervals.icu adds, or one it leaves out, must not fail the list.
const Listed = z.array(
  z.object({
    id: z.string(),
    sleepSecs: Value,
    sleepScore: Value,
    sleepQuality: Value,
    restingHR: Value,
    hrv: Value,
    hrvSDNN: Value,
  })
)

/** Lists an Athlete's wellness at Intervals.icu, one record per local day, with only the fields TrainWise reads. */
export const httpIntervalsWellness = (
  url: string,
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now
): IntervalsWellnessApi => {
  if (url === '')
    throw new Error('Intervals.icu is not configured for this Worker.')
  return {
    listWellness: async ({
      accessToken,
      providerAthleteId,
      oldest,
      newest,
    }) => {
      // `.json` is our reading of the document, which names `{ext}` and says only that `.csv` gives CSV.
      const at = new URL(
        `/api/v1/athlete/${encodeURIComponent(providerAthleteId)}/wellness.json`,
        url
      )
      at.search = new URLSearchParams({
        oldest,
        newest,
        fields: INTERVALS_WELLNESS_FIELDS.join(','),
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
      if (response.status === 401) return { outcome: 'refused' }
      // The token works but was not granted wellness, so the Connection is kept and nothing is stored.
      if (response.status === 403) return { outcome: 'forbidden' }
      if (!response.ok) return { outcome: 'unavailable' }
      const body = Listed.safeParse(await response.json().catch(() => null))
      if (!body.success)
        throw new UnknownShape('intervals.wellness', body.error)
      return { outcome: 'answered', value: body.data }
    },
  }
}
