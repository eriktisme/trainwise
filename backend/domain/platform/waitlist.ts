import { z } from 'zod'

import type { ClerkSettings } from './clerk'
import { errorIdentity, log } from './log'

export interface TurnstileSettings {
  /** https://challenges.cloudflare.com deployed; the fake one locally and in every test. */
  readonly url: string
  readonly secretKey: string
}

export type WaitlistJoin = 'joined' | 'invalid' | 'unverified' | 'failed'

const SERVICE = 'waitlist'
const TIMEOUT_MS = 10_000

// The site checks the same: RFC 5321 caps an address at 254 characters.
const Email = z.string().trim().toLowerCase().max(254).pipe(z.email())

const Siteverify = z.object({ success: z.boolean() })

const ClerkWaitlistEntry = z.object({ id: z.string().min(1) })

const verified = async (
  turnstile: TurnstileSettings,
  token: string,
  ip: string,
  fetcher: typeof fetch
): Promise<boolean | 'failed'> => {
  const body = new FormData()
  body.set('secret', turnstile.secretKey)
  body.set('response', token)
  if (ip !== '') body.set('remoteip', ip)
  const response = await fetcher(
    new URL('/turnstile/v0/siteverify', turnstile.url),
    { method: 'POST', body, signal: AbortSignal.timeout(TIMEOUT_MS) }
  ).catch((error: unknown) => {
    log({
      service: SERVICE,
      event: 'turnstile unreachable',
      reason: errorIdentity(error),
    })
    return undefined
  })
  const answer = Siteverify.safeParse(
    response?.ok === true
      ? await response.json().catch(() => undefined)
      : undefined
  )
  if (answer.success) return answer.data.success
  log({
    service: SERVICE,
    event: 'turnstile refused',
    status: response?.status,
  })
  return 'failed'
}

/**
 * Adds an address to Clerk's waitlist once Turnstile says a person sent it.
 * Clerk returns the existing entry for an address it already has, so the
 * site never reveals who is on the list.
 */
export const joinWaitlist = async (
  request: {
    readonly email: string
    readonly token: string
    readonly ip: string
  },
  settings: {
    readonly clerk: ClerkSettings
    readonly turnstile: TurnstileSettings
  },
  fetcher: typeof fetch = fetch
): Promise<WaitlistJoin> => {
  const email = Email.safeParse(request.email)
  if (!email.success) return 'invalid'
  const { clerk, turnstile } = settings
  if (
    clerk.apiUrl === '' ||
    clerk.secretKey === '' ||
    turnstile.url === '' ||
    turnstile.secretKey === ''
  ) {
    log({ service: SERVICE, event: 'waitlist unconfigured' })
    return 'failed'
  }
  if (request.token === '') return 'unverified'
  const human = await verified(turnstile, request.token, request.ip, fetcher)
  if (human === 'failed') return 'failed'
  if (!human) return 'unverified'
  const response = await fetcher(
    new URL('/v1/waitlist_entries', clerk.apiUrl),
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${clerk.secretKey}`,
        'Content-Type': 'application/json',
      },
      // No email from Clerk on joining: the site promises only the invite.
      body: JSON.stringify({ email_address: email.data, notify: false }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }
  ).catch((error: unknown) => {
    log({
      service: SERVICE,
      event: 'clerk unreachable',
      reason: errorIdentity(error),
    })
    return undefined
  })
  if (response === undefined) return 'failed'
  if (response.status === 422) return 'invalid'
  const entry = ClerkWaitlistEntry.safeParse(
    response.ok ? await response.json().catch(() => undefined) : undefined
  )
  if (entry.success) return 'joined'
  log({ service: SERVICE, event: 'clerk refused', status: response.status })
  return 'failed'
}
