import { z } from 'zod'

import type { ClerkSettings } from './clerk'
import { errorIdentity } from '@repo/contracts'
import { log } from './log'
import { addToBrevo, type BrevoSettings, isConfigured } from './season-log'

export interface TurnstileSettings {
  readonly url: string
  readonly secretKey: string
}

export type WaitlistJoin = 'joined' | 'invalid' | 'unverified' | 'failed'

const SERVICE = 'waitlist'
const TIMEOUT_MS = 10_000

// RFC 5321 caps an address at 254 characters; the site checks the same.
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

/*
 * Clerk returns the existing entry for an address it already has, and the
 * season log list keeps one, so joining never reveals who is on either, and
 * joining again after a failure finishes what the first try started.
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
  outside: {
    /** Keeps the address and when it asked, in TrainWise's own database. */
    readonly subscribe: (email: string) => Promise<void>
    readonly fetcher?: typeof fetch
  }
): Promise<WaitlistJoin> => {
  const { subscribe, fetcher = fetch } = outside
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
  if (!entry.success) {
    log({ service: SERVICE, event: 'clerk refused', status: response.status })
    return 'failed'
  }
  if (!request.seasonLog) return 'joined'
  // Kept first, so Brevo never holds an address whose consent TrainWise has no record of.
  const kept = await subscribe(email.data).then(
    () => true,
    (error: unknown) => {
      log({
        service: SERVICE,
        event: 'season log not kept',
        reason: errorIdentity(error),
      })
      return false
    }
  )
  if (!kept) return 'failed'
  return (await addToBrevo(email.data, brevo, fetcher)) ? 'joined' : 'failed'
}
