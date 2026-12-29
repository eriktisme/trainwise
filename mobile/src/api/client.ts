import { getClerkInstance } from '@clerk/expo'
import { TEST_DAYS_AHEAD_HEADER, TIME_ZONE_HEADER } from '@repo/contracts'
import Constants from 'expo-constants'
import { getNetworkStateAsync } from 'expo-network'
import { fetch as streamingFetch } from 'expo/fetch'
import type { z } from 'zod'

import { appVersionHeader } from './app-version'
import { answersInTime, whileReachable } from './reach'
import { failureOf, type NoAnswer } from './status'
import { testDaysAheadHeader } from './test-days-ahead'
import { testApiUrl, testOffline } from './test-offline'
import { phoneTimeZone } from './time-zone'

const API_URL: unknown = Constants.expoConfig?.extra?.apiUrl

const apiUrl = (): unknown => testApiUrl() ?? API_URL

export type ApiResult<T> =
  | { readonly ok: true; readonly data: T }
  | {
      readonly ok: false
      /** `rejected` is a 4xx: the request itself is wrong, so sending it again cannot help. */
      readonly reason:
        | 'not configured'
        /** The phone has no connection. */
        | 'offline'
        /** It has one, and TrainWise did not answer: a network that blocks it, an outage and a poor connection look alike. */
        | 'unreachable'
        | 'signed out'
        /** A 429: the API asked this phone to slow down, so it asks again later. */
        | 'rate limited'
        | 'rejected'
        | 'failed'
      /** The answer's status, when the API answered. */
      readonly status?: number
      /** The seconds the API asked this phone to wait with `Retry-After`, if it named any. */
      readonly retryAfterSeconds?: number
    }

/** A request that changes something, with its JSON body if it has one. */
export type Change = {
  readonly method: 'POST' | 'PUT' | 'DELETE'
  readonly body?: unknown
}

// Answers without a session, so it says only whether TrainWise can be reached; a refusal is an answer too.
const checkHealth = (url: string) => (signal: AbortSignal) =>
  streamingFetch(`${url}/health`, { signal })

/** Whether the phone has a connection; when it cannot say, one that is there is assumed. */
export const hasConnection = async (): Promise<boolean> => {
  if (testOffline()) return false
  try {
    // On iOS isInternetReachable only repeats isConnected, so it proves nothing more.
    return (await getNetworkStateAsync()).isConnected !== false
  } catch {
    return true
  }
}

const noAnswer = async (): Promise<{
  readonly ok: false
  readonly reason: NoAnswer
}> => ({
  ok: false,
  reason: (await hasConnection()) ? 'unreachable' : 'offline',
})

/** Why TrainWise cannot be reached now, or undefined when it can, for what must not be sent into the dark, such as deleting the account. */
export const whyNotReached = async (): Promise<NoAnswer | undefined> =>
  !testOffline() && (await answersInTime(checkHealth(String(apiUrl()))))
    ? undefined
    : (await noAnswer()).reason

// Hands over the answer as it arrives, so one that is still arriving is told from one that stopped.
const readText = async (
  body: ReadableStream<Uint8Array> | null,
  onText: (text: string) => void
): Promise<void> => {
  if (body === null) return
  const reader = body.getReader()
  const decoder = new TextDecoder()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    onText(decoder.decode(value, { stream: true }))
  }
}

// An answer that is no JSON is TrainWise's fault, not a missing one.
const jsonOf = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/*
 * Calls the API as the signed-in person, with their current Clerk session
 * token, and checks the answer against its `@repo/contracts` shape. Expected
 * outcomes, such as having no connection, come back as a result rather than an
 * exception, so the caller decides what each one means.
 */
export const callApi = async <T>(
  path: string,
  shape: z.ZodType<T>,
  change?: Change
): Promise<ApiResult<T>> => {
  const url = apiUrl()
  if (typeof url !== 'string') return { ok: false, reason: 'not configured' }
  if (testOffline()) return { ok: false, reason: 'offline' }
  try {
    return await whileReachable(async ({ signal, arrived }) => {
      const token = await getClerkInstance().session?.getToken()
      if (token == null) return { ok: false, reason: 'signed out' }
      const json = change?.body !== undefined
      const response = await streamingFetch(`${url}${path}`, {
        method: change?.method,
        headers: {
          Authorization: `Bearer ${token}`,
          [TIME_ZONE_HEADER]: phoneTimeZone(),
          ...appVersionHeader(),
          ...testDaysAheadHeader(TEST_DAYS_AHEAD_HEADER),
          ...(json ? { 'Content-Type': 'application/json' } : {}),
        },
        body: json ? JSON.stringify(change.body) : undefined,
        signal,
      })
      arrived()
      if (!response.ok) {
        const retryAfter = Number(response.headers.get('Retry-After'))
        return {
          ok: false,
          reason: failureOf(response.status),
          status: response.status,
          ...(Number.isInteger(retryAfter) && retryAfter > 0
            ? { retryAfterSeconds: retryAfter }
            : {}),
        }
      }
      let text = ''
      await readText(response.body, (piece) => {
        arrived()
        text += piece
      })
      const parsed = shape.safeParse(jsonOf(text))
      return parsed.success
        ? { ok: true, data: parsed.data }
        : { ok: false, reason: 'failed' }
    }, checkHealth(url))
  } catch {
    return noAnswer()
  }
}

/*
 * Sends a request as the signed-in person and hands each piece of the answer
 * to `onText` as it arrives, for an answer streamed as server-sent events.
 * It settles once the stream ends; one cut off part-way counts as no answer.
 */
export const streamApi = async (
  path: string,
  body: unknown,
  onText: (text: string) => void
): Promise<
  { readonly ok: true } | Extract<ApiResult<never>, { ok: false }>
> => {
  const url = apiUrl()
  if (typeof url !== 'string') return { ok: false, reason: 'not configured' }
  if (testOffline()) return { ok: false, reason: 'offline' }
  try {
    return await whileReachable(async ({ signal, arrived }) => {
      const token = await getClerkInstance().session?.getToken()
      if (token == null) return { ok: false, reason: 'signed out' }
      const response = await streamingFetch(`${url}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          [TIME_ZONE_HEADER]: phoneTimeZone(),
          ...appVersionHeader(),
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify(body),
        signal,
      })
      arrived()
      if (!response.ok || response.body === null)
        return {
          ok: false,
          reason: failureOf(response.status),
          status: response.status,
        }
      await readText(response.body, (text) => {
        arrived()
        onText(text)
      })
      return { ok: true }
    }, checkHealth(url))
  } catch {
    return noAnswer()
  }
}
