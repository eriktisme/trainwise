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
}

export type RevenueCatAnswer =
  | { readonly outcome: 'read'; readonly entitlement: EntitlementRead }
  | { readonly outcome: 'customer not found' }
  /** Worth trying again: RevenueCat was unreachable, busy or failing. */
  | { readonly outcome: 'unavailable'; readonly retryAfterSeconds?: number }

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
      gives_access: z.boolean(),
      auto_renewal_status: z.string(),
      status: z.string(),
      store: z.string(),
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
const isPassing = (status: number): boolean =>
  status === 423 || status === 429 || status >= 500

type Got<T> =
  | { readonly outcome: 'got'; readonly body: T }
  | Exclude<RevenueCatAnswer, { readonly outcome: 'read' }>

const get = async <T>(
  settings: RevenueCatSettings,
  athleteId: string,
  path: string,
  shape: z.ZodType<T>
): Promise<Got<T>> => {
  const response = await fetch(
    new URL(
      `/v2/projects/${encodeURIComponent(settings.projectId)}/customers/${encodeURIComponent(athleteId)}${path}`,
      settings.apiUrl
    ),
    {
      headers: { Authorization: `Bearer ${settings.apiKey}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }
  ).catch(() => undefined)
  if (response === undefined) return { outcome: 'unavailable' }
  if (response.status === 404) return { outcome: 'customer not found' }
  if (isPassing(response.status))
    return { outcome: 'unavailable', retryAfterSeconds: await waitOf(response) }
  if (!response.ok) throw new RevenueCatRefused(response.status)
  const sent: unknown = await response.json().catch(() => undefined)
  // Cut off on the way, unlike a body of another shape, which is a fault to look into.
  if (sent === undefined) return { outcome: 'unavailable' }
  return { outcome: 'got', body: shape.parse(sent) }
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
  if ([settings.apiUrl, settings.projectId, settings.apiKey].includes(''))
    throw new Error('RevenueCat is not configured for this Worker.')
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
        productId: item.product_id,
        periodEndsAt: item.ends_at,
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
