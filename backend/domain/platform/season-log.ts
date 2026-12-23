import { eq, sql } from 'drizzle-orm'
import { z } from 'zod'

import type { Transaction } from '@/domain/db/connection'

import { seasonLogSubscribers } from './season-log-tables'

/*
 * The season log is sent from Brevo, a newsletter service in the EU, which
 * keeps the list it sends to and every email's unsubscribe link. Asking for
 * it is double opt-in: Brevo emails a link, and the address joins the list
 * only once its owner follows it. Brevo's webhook then tells us, and our own
 * table keeps the confirmed address and when it was confirmed, until the
 * same webhook says it unsubscribed, so we never hold an address nobody
 * confirmed.
 */
export interface BrevoSettings {
  readonly url: string
  readonly apiKey: string
  /** The ID of the list the season log is sent to, as Brevo shows it. */
  readonly listId: string
  /** The ID of the double opt-in template whose link confirms the address. */
  readonly doiTemplateId: string
  /** The trainwise.dev page Brevo sends someone to once they confirm. */
  readonly confirmedUrl: string
}

/** Told of each fault of TrainWise's own or of a service it needs, so someone hears of it: the visitor only sees that joining failed. */
export type OnFault = (event: string, error: unknown) => void

const TIMEOUT_MS = 10_000

const isId = (value: string): boolean =>
  Number.isSafeInteger(Number(value)) && Number(value) > 0

export const isConfigured = (brevo: BrevoSettings): boolean =>
  brevo.url !== '' &&
  brevo.apiKey !== '' &&
  isId(brevo.listId) &&
  isId(brevo.doiTemplateId) &&
  brevo.confirmedUrl.startsWith('http')

/** Carries only the status and Brevo's own code, never its message, which may quote the address. */
export class BrevoRefused extends Error {
  readonly code: string

  constructor(status: number, code?: string) {
    super('Brevo refused TrainWise.')
    this.name = 'BrevoRefused'
    this.code = code === undefined ? `${status}` : `${status}.${code}`
  }
}

const BrevoRefusal = z.object({ code: z.string().regex(/^[a-z_]{1,36}$/) })

// An address already here keeps the time it was first confirmed, which the database sets, since the role may write only the address.
const subscribe = async (tx: Transaction, email: string): Promise<void> => {
  await tx.execute(
    sql`insert into ${seasonLogSubscribers} (email) values (${email}) on conflict do nothing`
  )
}

const unsubscribe = async (tx: Transaction, email: string): Promise<void> => {
  await tx
    .delete(seasonLogSubscribers)
    .where(eq(seasonLogSubscribers.email, email))
}

/*
 * Asks Brevo to email its double opt-in link. Nothing joins the list until
 * the link is followed, so asking twice only sends the link again.
 */
export const askToConfirm = async (
  email: string,
  brevo: BrevoSettings,
  onFault: OnFault,
  fetcher: typeof fetch = fetch
): Promise<boolean> => {
  const response = await fetcher(
    new URL('/v3/contacts/doubleOptinConfirmation', brevo.url),
    {
      method: 'POST',
      headers: {
        'api-key': brevo.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        email,
        includeListIds: [Number(brevo.listId)],
        templateId: Number(brevo.doiTemplateId),
        redirectionUrl: brevo.confirmedUrl,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }
  ).catch((error: unknown) => {
    onFault('brevo unreachable', error)
    return undefined
  })
  if (response === undefined) return false
  if (response.ok) return true
  const refusal = BrevoRefusal.safeParse(
    await response.json().catch(() => undefined)
  )
  onFault(
    'brevo refused',
    new BrevoRefused(response.status, refusal.data?.code)
  )
  return false
}

// Spelled as Brevo's webhooks send them, and as its API names them.
const ADDED = new Set(['list_addition', 'listAddition'])

// Each means Brevo sends this address nothing more.
const STOPPED = new Set([
  'unsubscribe',
  'unsubscribed',
  'spam',
  'hard_bounce',
  'hardBounce',
  'contact_deleted',
  'contactDeleted',
])

const BrevoEvent = z.object({
  event: z.string(),
  email: z.string(),
  list_id: z.array(z.number()).optional(),
})

const BrevoWebhook = z.union([BrevoEvent, z.array(BrevoEvent)])

export interface SeasonLogChange {
  readonly email: string
  readonly change: 'confirmed' | 'stopped'
}

/**
 * What a Brevo webhook changes on the season log list, in the order Brevo
 * sent it, or undefined for a body Brevo would not send. An address added to
 * the list is one whose owner confirmed, since only the double opt-in link
 * adds one.
 */
export const seasonLogChangesOf = (
  body: unknown,
  listId: string
): SeasonLogChange[] | undefined => {
  const parsed = BrevoWebhook.safeParse(body)
  if (!parsed.success) return undefined
  const events = Array.isArray(parsed.data) ? parsed.data : [parsed.data]
  return events.flatMap(({ event, email, list_id }): SeasonLogChange[] => {
    const address = email.trim().toLowerCase()
    if (STOPPED.has(event)) return [{ email: address, change: 'stopped' }]
    if (ADDED.has(event) && (list_id ?? []).includes(Number(listId)))
      return [{ email: address, change: 'confirmed' }]
    return []
  })
}

/** Applies the changes in order, so an address confirmed then unsubscribed in one batch ends up gone. */
export const applySeasonLogChanges = async (
  tx: Transaction,
  changes: readonly SeasonLogChange[]
): Promise<void> => {
  for (const { email, change } of changes)
    await (change === 'confirmed'
      ? subscribe(tx, email)
      : unsubscribe(tx, email))
}
