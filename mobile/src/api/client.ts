import { getClerkInstance } from '@clerk/expo'
import { TEST_DAYS_AHEAD_HEADER, TIME_ZONE_HEADER } from '@repo/contracts'
import Constants from 'expo-constants'
import { fetch as streamingFetch } from 'expo/fetch'
import type { z } from 'zod'

import { appVersionHeader } from './app-version'
import { failureOf } from './status'
import { testDaysAheadHeader } from './test-days-ahead'
import { testOffline } from './test-offline'
import { phoneTimeZone } from './time-zone'

const API_URL: unknown = Constants.expoConfig?.extra?.apiUrl

export type ApiResult<T> =
  | { readonly ok: true; readonly data: T }
  | {
      readonly ok: false
      /** `rejected` is a 4xx: the request itself is wrong, so sending it again cannot help. */
      readonly reason:
        | 'not configured'
        | 'offline'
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

/*
 * Calls the API as the signed-in person, with their current Clerk session
 * token, and checks the answer against its `@repo/contracts` shape. Expected
 * outcomes, such as having no signal, come back as a result rather than an
 * exception, so the caller decides what each one means.
 */
export const callApi = async <T>(
  path: string,
  shape: z.ZodType<T>,
  change?: Change
): Promise<ApiResult<T>> => {
  if (typeof API_URL !== 'string')
    return { ok: false, reason: 'not configured' }
  if (testOffline()) return { ok: false, reason: 'offline' }
  let token: string | null | undefined
  try {
    token = await getClerkInstance().session?.getToken()
  } catch {
    return { ok: false, reason: 'offline' }
  }
  if (token == null) return { ok: false, reason: 'signed out' }
  let response: Response
  let body: unknown
  try {
    const json = change?.body !== undefined
    response = await fetch(`${API_URL}${path}`, {
      method: change?.method,
      headers: {
        Authorization: `Bearer ${token}`,
        [TIME_ZONE_HEADER]: phoneTimeZone(),
        ...appVersionHeader(),
        ...testDaysAheadHeader(TEST_DAYS_AHEAD_HEADER),
        ...(json ? { 'Content-Type': 'application/json' } : {}),
      },
      body: json ? JSON.stringify(change.body) : undefined,
    })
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
    body = await response.json()
  } catch {
    return { ok: false, reason: 'offline' }
  }
  const parsed = shape.safeParse(body)
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, reason: 'failed' }
}

/*
 * Sends a request as the signed-in person and hands each piece of the answer
 * to `onText` as it arrives, for an answer streamed as server-sent events.
 * React Native's own fetch waits for the whole body, so this uses Expo's.
 * It settles once the stream ends; a stream cut off part-way counts as offline.
 */
export const streamApi = async (
  path: string,
  body: unknown,
  onText: (text: string) => void
): Promise<
  { readonly ok: true } | Extract<ApiResult<never>, { ok: false }>
> => {
  if (typeof API_URL !== 'string')
    return { ok: false, reason: 'not configured' }
  if (testOffline()) return { ok: false, reason: 'offline' }
  let token: string | null | undefined
  try {
    token = await getClerkInstance().session?.getToken()
  } catch {
    return { ok: false, reason: 'offline' }
  }
  if (token == null) return { ok: false, reason: 'signed out' }
  try {
    const response = await streamingFetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        [TIME_ZONE_HEADER]: phoneTimeZone(),
        ...appVersionHeader(),
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(body),
    })
    if (!response.ok || response.body === null)
      return {
        ok: false,
        reason: failureOf(response.status),
        status: response.status,
      }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      onText(decoder.decode(value, { stream: true }))
    }
    return { ok: true }
  } catch {
    return { ok: false, reason: 'offline' }
  }
}
