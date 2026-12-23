import { z } from 'zod'

import type { Exchange, IntervalsApi } from '../app/ports'
import { UnknownShape } from './unknown-shape'

export interface IntervalsSettings {
  /** https://intervals.icu deployed; a fake one in every test and, by default, locally. */
  readonly url: string
  readonly clientId: string
  readonly clientSecret: string
}

const TokenResponse = z.object({
  access_token: z.string().min(1),
  scope: z.string(),
  athlete: z.object({ id: z.union([z.string(), z.number()]) }),
})

const TIMEOUT_MS = 10_000

/** Only a 2xx, or a 401 for a token Intervals.icu no longer knows, says the token is gone. */
const isRevoked = ({ ok, status }: Response) => ok || status === 401

const isUnavailable = (status: number) => status === 429 || status >= 500

/** Revokes a token at Intervals.icu, which needs no OAuth client, so the jobs Worker can too; it also stops its webhooks for the Athlete. */
export const httpRevoke =
  (url: string, fetcher: typeof fetch = fetch): IntervalsApi['revoke'] =>
  async (accessToken) => {
    const response = await fetcher(new URL('/api/v1/disconnect-app', url), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => undefined)
    return response !== undefined && isRevoked(response)
      ? 'revoked'
      : 'unavailable'
  }

// Its tokens never expire and come without a refresh token, so a Connection holds one access token.
export const httpIntervals = (
  settings: IntervalsSettings,
  fetcher: typeof fetch = fetch
): IntervalsApi => {
  if (
    settings.url === '' ||
    settings.clientId === '' ||
    settings.clientSecret === ''
  )
    throw new Error('Intervals.icu is not configured for this Worker.')
  const at = (path: string) => new URL(path, settings.url)

  const call = async (
    path: string,
    init: RequestInit
  ): Promise<Response | undefined> => {
    try {
      return await fetcher(at(path), {
        ...init,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch {
      return undefined
    }
  }

  return {
    authorizeUrl: ({ state, challenge, redirectUri, scope }) => {
      const url = at('/oauth/authorize')
      url.search = new URLSearchParams({
        client_id: settings.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope,
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
      }).toString()
      return url.toString()
    },
    exchange: async ({ code, verifier, redirectUri }): Promise<Exchange> => {
      const response = await call('/api/oauth/token', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: settings.clientId,
          client_secret: settings.clientSecret,
          code,
          code_verifier: verifier,
          redirect_uri: redirectUri,
        }),
      })
      if (response === undefined || isUnavailable(response.status))
        return { outcome: 'unavailable' }
      if (!response.ok) return { outcome: 'refused' }
      const body = TokenResponse.safeParse(await response.json())
      if (!body.success) throw new UnknownShape('intervals.token', body.error)
      return {
        outcome: 'granted',
        accessToken: body.data.access_token,
        scope: body.data.scope,
        providerAthleteId: String(body.data.athlete.id),
      }
    },
    revoke: httpRevoke(settings.url, fetcher),
  }
}
