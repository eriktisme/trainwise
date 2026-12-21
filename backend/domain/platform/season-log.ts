import { errorIdentity } from '@repo/contracts'
import { inArray, sql } from 'drizzle-orm'
import { z } from 'zod'

import type { Transaction } from '@/domain/db/connection'

import { log } from './log'
import { seasonLogSubscribers } from './season-log-tables'

/*
 * The season log is sent from Brevo, a newsletter service in the EU, which
 * keeps the list it sends to and every email's unsubscribe link. Our own
 * table keeps who asked and when, and Brevo's webhook removes an address
 * from it once that person unsubscribes, so neither keeps an address the
 * other has let go.
 */
export interface BrevoSettings {
  readonly url: string
  readonly apiKey: string
  /** The ID of the list the season log is sent to, as Brevo shows it. */
  readonly listId: string
}

const SERVICE = 'season log'
const TIMEOUT_MS = 10_000

export const isConfigured = (brevo: BrevoSettings): boolean =>
  brevo.url !== '' &&
  brevo.apiKey !== '' &&
  Number.isSafeInteger(Number(brevo.listId)) &&
  Number(brevo.listId) > 0

// An address already here keeps the time it first asked, which the database sets, since the role may write only the address.
export const subscribe = async (
  tx: Transaction,
  email: string
): Promise<void> => {
  await tx.execute(
    sql`insert into ${seasonLogSubscribers} (email) values (${email}) on conflict do nothing`
  )
}

export const unsubscribe = async (
  tx: Transaction,
  emails: readonly string[]
): Promise<void> => {
  if (emails.length === 0) return
  await tx
    .delete(seasonLogSubscribers)
    .where(inArray(seasonLogSubscribers.email, [...emails]))
}

/*
 * Adds the address to the list, or updates it if Brevo has it, so asking
 * twice changes nothing. It also lifts Brevo's block on an address that once
 * unsubscribed, since its owner has just asked again.
 */
export const addToBrevo = async (
  email: string,
  brevo: BrevoSettings,
  fetcher: typeof fetch = fetch
): Promise<boolean> => {
  const response = await fetcher(new URL('/v3/contacts', brevo.url), {
    method: 'POST',
    headers: {
      'api-key': brevo.apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      email,
      listIds: [Number(brevo.listId)],
      updateEnabled: true,
      emailBlacklisted: false,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch((error: unknown) => {
    log({
      service: SERVICE,
      event: 'brevo unreachable',
      reason: errorIdentity(error),
    })
    return undefined
  })
  if (response === undefined) return false
  if (response.ok) return true
  log({ service: SERVICE, event: 'brevo refused', status: response.status })
  return false
}

// Each means Brevo sends this address nothing more: spelled as Brevo's webhooks send them, and as its API names them.
const STOPPED = new Set([
  'unsubscribe',
  'unsubscribed',
  'spam',
  'hard_bounce',
  'hardBounce',
  'contact_deleted',
  'contactDeleted',
])

const BrevoEvent = z.object({ event: z.string(), email: z.string() })

const BrevoWebhook = z.union([BrevoEvent, z.array(BrevoEvent)])

/** The addresses a Brevo webhook says to stop sending to, or undefined for a body Brevo would not send. */
export const stoppedAddressesOf = (body: unknown): string[] | undefined => {
  const parsed = BrevoWebhook.safeParse(body)
  if (!parsed.success) return undefined
  const events = Array.isArray(parsed.data) ? parsed.data : [parsed.data]
  return [
    ...new Set(
      events
        .filter(({ event }) => STOPPED.has(event))
        .map(({ email }) => email.trim().toLowerCase())
    ),
  ]
}
