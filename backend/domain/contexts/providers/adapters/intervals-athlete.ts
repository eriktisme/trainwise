import type { IntervalsAthleteApi } from '../app/ports'
import { retryAfterMs } from '../domain/budget'
import { IntervalsAthlete } from '../domain/intervals-thresholds'
import { UnknownShape } from './unknown-shape'

const TIMEOUT_MS = 10_000

// Reads with an Athlete's own token, so it needs neither the client ID nor its secret.
export const httpIntervalsAthlete = (
  url: string,
  fetcher: typeof fetch = fetch
): IntervalsAthleteApi => ({
  athlete: async (accessToken, providerAthleteId) => {
    if (url === '')
      throw new Error('Intervals.icu is not configured for this Worker.')
    let response: Response
    try {
      response = await fetcher(
        new URL(
          `/api/v1/athlete/${encodeURIComponent(providerAthleteId)}`,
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
          Date.now()
        ),
      }
    if (response.status >= 500) return { outcome: 'unavailable' }
    // The Athlete revoked TrainWise at Intervals.icu, or its token no longer reads them.
    if (response.status === 401 || response.status === 403)
      return { outcome: 'refused' }
    if (!response.ok)
      throw new Error(
        `Intervals.icu answered an athlete read with ${response.status}.`
      )
    const body = IntervalsAthlete.safeParse(await response.json())
    if (!body.success) throw new UnknownShape('intervals.athlete', body.error)
    return { outcome: 'found', athlete: body.data }
  },
})
