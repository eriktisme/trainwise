import { z } from 'zod'

import { ClerkRefused, type ClerkSettings } from './clerk'
import {
  askToConfirm,
  type BrevoSettings,
  isConfigured,
  type OnFault,
} from './season-log'

export interface TurnstileSettings {
  readonly url: string
  readonly secretKey: string
}

export type WaitlistJoin = 'joined' | 'invalid' | 'unverified' | 'failed'

class TurnstileRefused extends Error {
  override readonly name = 'TurnstileRefused'

  constructor(readonly status: number) {
    super('Turnstile did not check the token.')
  }
}

class WaitlistUnconfigured extends Error {
  override readonly name = 'WaitlistUnconfigured'
}

const TIMEOUT_MS = 10_000

// RFC 5321 caps an address at 254 characters; the site checks the same.
const Email = z.string().trim().toLowerCase().max(254).pipe(z.email())

const Siteverify = z.object({ success: z.boolean() })

const ClerkWaitlistEntry = z.object({ id: z.string().min(1) })

const verified = async (
  turnstile: TurnstileSettings,
  token: string,
  ip: string,
  onFault: OnFault,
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
    onFault('turnstile unreachable', error)
    return undefined
  })
  if (response === undefined) return 'failed'
  const answer = Siteverify.safeParse(
    response.ok ? await response.json().catch(() => undefined) : undefined
  )
  if (answer.success) return answer.data.success
  onFault('turnstile refused', new TurnstileRefused(response.status))
  return 'failed'
}

/*
 * Clerk returns the existing entry for an address it already has, and Brevo
 * only sends its confirmation link again, so joining never reveals who is on
 * either, and joining again after a failure finishes what the first try
 * started.
 */
export const joinWaitlist = async (
  request: {
    readonly email: string
    readonly token: string
    readonly ip: string
    /** Whether they ticked "Send me the season log", a choice of its own. */
    readonly seasonLog: boolean
  },
  settings: {
    readonly clerk: ClerkSettings
    readonly turnstile: TurnstileSettings
    readonly brevo: BrevoSettings
  },
  onFault: OnFault,
  fetcher: typeof fetch = fetch
): Promise<WaitlistJoin> => {
  const email = Email.safeParse(request.email)
  if (!email.success) return 'invalid'
  const { clerk, turnstile, brevo } = settings
  if (
    clerk.apiUrl === '' ||
    clerk.secretKey === '' ||
    turnstile.url === '' ||
    turnstile.secretKey === '' ||
    (request.seasonLog && !isConfigured(brevo))
  ) {
    onFault('waitlist unconfigured', new WaitlistUnconfigured())
    return 'failed'
  }
  if (request.token === '') return 'unverified'
  const human = await verified(
    turnstile,
    request.token,
    request.ip,
    onFault,
    fetcher
  )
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
    onFault('clerk unreachable', error)
    return undefined
  })
  if (response === undefined) return 'failed'
  if (response.status === 422) return 'invalid'
  const entry = ClerkWaitlistEntry.safeParse(
    response.ok ? await response.json().catch(() => undefined) : undefined
  )
  if (!entry.success) {
    onFault('clerk refused', new ClerkRefused(response.status))
    return 'failed'
  }
  if (!request.seasonLog) return 'joined'
  // Nothing is kept yet: the address joins the list, and our table, only once its owner follows Brevo's link.
  return (await askToConfirm(email.data, brevo, onFault, fetcher))
    ? 'joined'
    : 'failed'
}
