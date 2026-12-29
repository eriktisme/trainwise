import type { EntitlementBilling, RevenueCatSilence } from '@repo/contracts'
import { z } from 'zod'

import {
  type EntitledSubscription,
  entitlementFrom,
  type EntitlementRead,
} from '../domain/entitlement'

export interface RevenueCatSettings {
  /** https://api.revenuecat.com deployed; the fake one in every test and locally. */
  readonly apiUrl: string
  readonly projectId: string
  readonly apiKey: string
  /** RevenueCat's own ID of each product, which is all its subscriptions name; TrainWise's key may not look products up. */
  readonly productIds: Readonly<Record<EntitlementBilling, string>>
}

export type RevenueCatAnswer =
  | { readonly outcome: 'read'; readonly entitlement: EntitlementRead }
  | { readonly outcome: 'customer not found' }
  /** Worth trying again: RevenueCat was unreachable, busy or failing. */
  | {
      readonly outcome: 'unavailable'
      readonly why: RevenueCatSilence
      readonly retryAfterSeconds?: number
    }

/** RevenueCat refused TrainWise itself, such as a revoked key; it carries only the status, so a report of it names no one. */
export class RevenueCatRefused extends Error {
  readonly status: number

  constructor(status: number) {
    super('RevenueCat refused TrainWise.')
    this.name = 'RevenueCatRefused'
    this.status = status
  }
}

/** The entitlement's identifier, as step 8i of first_deploy.md makes it. */
const ENTITLEMENT = 'trainwise'

const TIMEOUT_MS = 10_000
const PAGE_LIMIT = 100

const moment = z
  .number()
  .nullable()
  .transform((ms) => (ms === null ? null : new Date(ms)))

// Statuses and stores are open text, since RevenueCat says it may add more.
const Subscriptions = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      product_id: z.string().nullable(),
      ends_at: moment,
      // Only the history reads it, so an answer without it still gives access.
      current_period_starts_at: moment.optional(),
      gives_access: z.boolean(),
      auto_renewal_status: z.string(),
      status: z.string(),
      store: z.string(),
      // Optional, so a read that decides access never fails for want of it.
      environment: z.string().optional(),
      entitlements: z.object({
        items: z.array(z.object({ id: z.string(), lookup_key: z.string() })),
      }),
    })
  ),
  next_page: z.string().nullable(),
})

const Customer = z.object({
  active_entitlements: z.object({
    items: z.array(
      z.object({ entitlement_id: z.string(), expires_at: moment })
    ),
  }),
})

const Backoff = z.object({ backoff_ms: z.number().positive() })

const waitOf = async (response: Response): Promise<number | undefined> => {
  const seconds = Number(response.headers.get('Retry-After'))
  if (Number.isInteger(seconds) && seconds > 0) return seconds
  const sent = Backoff.safeParse(await response.json().catch(() => undefined))
  return sent.success ? Math.ceil(sent.data.backoff_ms / 1000) : undefined
}

// 423 is RevenueCat changing the customer in another request.
const silenceOf = (status: number): RevenueCatSilence | undefined => {
  if (status === 423 || status === 429) return 'busy'
  return status >= 500 ? 'down' : undefined
}

const noAnswer = (error: unknown): NoAnswer => ({
  outcome: 'unavailable',
  why:
    error instanceof Error && error.name === 'TimeoutError' ? 'slow' : 'down',
})

type NoAnswer = Extract<RevenueCatAnswer, { outcome: 'unavailable' }>

/** For who only tries again, whatever kept RevenueCat from answering. */
type Unavailable = Omit<NoAnswer, 'why'>

type Got<T> =
  | { readonly outcome: 'got'; readonly body: T }
  | Exclude<RevenueCatAnswer, { readonly outcome: 'read' }>

/** Sends one request about the project's customers; any answer but a passing failure is the caller's to judge. */
const ask = async (
  settings: RevenueCatSettings,
  path: string,
  method: 'GET' | 'POST' = 'GET'
): Promise<
  { readonly outcome: 'answered'; readonly response: Response } | NoAnswer
> => {
  if ([settings.apiUrl, settings.projectId, settings.apiKey].includes(''))
    throw new Error('RevenueCat is not configured for this Worker.')
  const response = await fetch(
    new URL(
      `/v2/projects/${encodeURIComponent(settings.projectId)}/customers${path}`,
      settings.apiUrl
    ),
    {
      method,
      headers: { Authorization: `Bearer ${settings.apiKey}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }
  ).catch(noAnswer)
  if (!(response instanceof Response)) return response
  const why = silenceOf(response.status)
  if (why !== undefined)
    return {
      outcome: 'unavailable',
      why,
      retryAfterSeconds: await waitOf(response),
    }
  return { outcome: 'answered', response }
}

const get = async <T>(
  settings: RevenueCatSettings,
  athleteId: string,
  path: string,
  shape: z.ZodType<T>
): Promise<Got<T>> => {
  const answer = await ask(settings, `/${encodeURIComponent(athleteId)}${path}`)
  if (answer.outcome !== 'answered') return answer
  const { response } = answer
  if (response.status === 404) return { outcome: 'customer not found' }
  if (!response.ok) throw new RevenueCatRefused(response.status)
  let sent: unknown
  try {
    sent = await response.json()
  } catch (error) {
    // Cut off on the way, unlike a body of another shape, which is a fault to look into.
    return noAnswer(error)
  }
  return { outcome: 'got', body: shape.parse(sent) }
}

const billingOf = (
  { productIds }: RevenueCatSettings,
  productId: string | null
): EntitlementBilling | null => {
  if (productId === null) return null
  if (productId === productIds.yearly) return 'yearly'
  return productId === productIds.monthly ? 'monthly' : null
}

/**
 * Asks RevenueCat for the Athlete's Entitlement; its customer is the
 * Athlete's ID. TrainWise's key may not list the project's entitlements, so
 * the ID the customer's active entitlements go by is learnt from the
 * subscriptions, which name each by its identifier too.
 */
export const readRevenueCat = async (
  settings: RevenueCatSettings,
  athleteId: string,
  readAt: Date
): Promise<RevenueCatAnswer> => {
  const entitled: EntitledSubscription[] = []
  let entitlementId: string | undefined
  for (let after: string | undefined, more = true; more;) {
    const page = await get(
      settings,
      athleteId,
      `/subscriptions?limit=${PAGE_LIMIT}${after === undefined ? '' : `&starting_after=${encodeURIComponent(after)}`}`,
      Subscriptions
    )
    if (page.outcome !== 'got') return page
    for (const item of page.body.items) {
      const entitlement = item.entitlements.items.find(
        ({ lookup_key: key }) => key === ENTITLEMENT
      )
      if (entitlement === undefined) continue
      entitlementId = entitlement.id
      entitled.push({
        givesAccess: item.gives_access,
        status: item.status,
        store: item.store,
        // Its docs name only `production`, so any other is a test.
        sandbox: (item.environment ?? 'production') !== 'production',
        productId: item.product_id,
        billing: billingOf(settings, item.product_id),
        periodEndsAt: item.ends_at,
        periodStartsAt: item.current_period_starts_at ?? null,
        renewal: item.auto_renewal_status,
      })
    }
    after = page.body.items.at(-1)?.id
    more = page.body.next_page !== null && after !== undefined
  }
  if (!entitled.some(({ givesAccess }) => givesAccess))
    return {
      outcome: 'read',
      entitlement: entitlementFrom(entitled, undefined, readAt),
    }
  // Only the customer says when a grace period ends.
  const customer = await get(settings, athleteId, '', Customer)
  if (customer.outcome !== 'got') return customer
  const active = customer.body.active_entitlements.items.find(
    ({ entitlement_id: id }) => id === entitlementId
  )
  return {
    outcome: 'read',
    entitlement: entitlementFrom(entitled, active?.expires_at, readAt),
  }
}

/** What asking for the Athlete's Entitlement to be read at once came to. */
export type EntitlementRefresh =
  | {
      readonly outcome: 'read' | 'customer not found' | 'not a real athlete'
    }
  | Unavailable

export type RevenueCatBlock =
  | {
      readonly outcome:
        | 'blocked'
        | 'already blocked'
        | 'customer not found'
        | 'skipped'
    }
  | Unavailable

/**
 * Blocks the Athlete's ID at RevenueCat, which deletes any customer it has,
 * queued, and never makes one again, so a phone still signed in cannot bring
 * it back. It does not cancel the subscription, which only the Athlete can
 * do, in the store. Skipped without an address, which only a local
 * environment started without the fake lacks.
 */
export const blockRevenueCatCustomer = async (
  settings: RevenueCatSettings,
  athleteId: string
): Promise<RevenueCatBlock> => {
  if (settings.apiUrl === '') return { outcome: 'skipped' }
  const answer = await ask(
    settings,
    `/blocked_customers/${encodeURIComponent(athleteId)}`,
    'POST'
  )
  if (answer.outcome !== 'answered') return answer
  const { ok, status } = answer.response
  if (status === 404) return { outcome: 'customer not found' }
  // RevenueCat's 409 is a uniqueness violation: the ID is on the block list already.
  if (status === 409) return { outcome: 'already blocked' }
  if (!ok) throw new RevenueCatRefused(status)
  return { outcome: 'blocked' }
}
