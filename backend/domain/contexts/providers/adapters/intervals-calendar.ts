import { z } from 'zod'

import type { IntervalsAnswer } from '../app/ask-intervals'
import type { IntervalsCalendarApi } from '../app/deliver-workouts'
import { retryAfterMs } from '../domain/budget'
import { UnknownShape } from './unknown-shape'

const TIMEOUT_MS = 10_000

// Loose: only the two fields TrainWise keeps, of the Event Intervals.icu answers.
const Upserted = z.array(
  z.object({
    id: z.union([z.string(), z.number()]).transform(String),
    external_id: z.string().nullish(),
  })
)

// createMultipleEvents and deleteEventsBulk, as https://intervals.icu/api/v1/docs describes them: an upsert updates the event this OAuth app made with the same external_id, and a deletion ignores one already gone.
export const httpIntervalsCalendar = (
  url: string,
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now
): IntervalsCalendarApi => {
  if (url === '')
    throw new Error('Intervals.icu is not configured for this Worker.')
  const send = async (
    accessToken: string,
    path: string,
    method: 'POST' | 'PUT',
    body: unknown
  ): Promise<IntervalsAnswer<unknown>> => {
    let response: Response
    try {
      response = await fetcher(new URL(path, url), {
        method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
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
    // The token reads the Athlete, but was not granted their calendar.
    if (response.status === 403) return { outcome: 'forbidden' }
    // An event that is not there needs no deleting.
    if (response.status === 404 && method === 'PUT')
      return { outcome: 'answered', value: null }
    if (!response.ok) return { outcome: 'unavailable' }
    return {
      outcome: 'answered',
      value: await response.json().catch(() => null),
    }
  }
  const eventsOf = (providerAthleteId: string) =>
    `/api/v1/athlete/${encodeURIComponent(providerAthleteId)}/events`
  return {
    upsert: async ({ accessToken, providerAthleteId, events }) => {
      const answer = await send(
        accessToken,
        `${eventsOf(providerAthleteId)}/bulk?upsert=true`,
        'POST',
        events
      )
      if (answer.outcome !== 'answered') return answer
      const body = Upserted.safeParse(answer.value)
      if (!body.success) throw new UnknownShape('intervals.events', body.error)
      return {
        outcome: 'answered',
        value: new Map(
          body.data.flatMap(({ id, external_id }) =>
            external_id === null || external_id === undefined
              ? []
              : [[external_id, id] as const]
          )
        ),
      }
    },
    remove: async ({ accessToken, externalIds }) => {
      const answer = await send(
        accessToken,
        // 0 is the token's own athlete, so no trace of the request says whose calendar it was.
        `${eventsOf('0')}/bulk-delete`,
        'PUT',
        externalIds.map((externalId) => ({ external_id: externalId }))
      )
      return answer.outcome === 'answered'
        ? { outcome: 'answered', value: null }
        : answer
    },
  }
}
