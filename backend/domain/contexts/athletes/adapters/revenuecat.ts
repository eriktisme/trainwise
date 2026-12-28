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

type Unavailable = Extract<RevenueCatAnswer, { outcome: 'unavailable' }>

type Got<T> =
  | { readonly outcome: 'got'; readonly body: T }
  | Exclude<RevenueCatAnswer, { readonly outcome: 'read' }>

/** Sends one request about the project's customers, a POST when it has a body; any answer but a passing failure is the caller's to judge. */
const ask = async (
  settings: RevenueCatSettings,
  path: string,
  body?: Readonly<Record<string, string | number>>
): Promise<
  { readonly outcome: 'answered'; readonly response: Response } | Unavailable
> => {
  if ([settings.apiUrl, settings.projectId, settings.apiKey].includes(''))
    throw new Error('RevenueCat is not configured for this Worker.')
  const response = await fetch(
    new URL(
      `/v2/projects/${encodeURIComponent(settings.projectId)}/customers${path}`,
      settings.apiUrl
    ),
    {
      headers: {
        Authorization: `Bearer ${settings.apiKey}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(body === undefined
        ? {}
        : { method: 'POST', body: JSON.stringify(body) }),
    }
  ).catch(() => undefined)
  if (response === undefined) return { outcome: 'unavailable' }
  if (isPassing(response.status))
    return { outcome: 'unavailable', retryAfterSeconds: await waitOf(response) }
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

/**
 * Grants the Athlete the Entitlement until `until`, making them RevenueCat's
 * customer first, since it grants nothing to one it does not have. Asked
 * twice it grants once: RevenueCat ignores a grant ending within two hours
 * of an earlier one.
 */
export const grantEntitlement = async (
  settings: RevenueCatSettings & {
    /** RevenueCat's own ID of the `trainwise` entitlement, which TrainWise's key may not look up. */
    readonly entitlementId: string
  },
  athleteId: string,
  until: Date
): Promise<{ readonly outcome: 'granted' } | Unavailable> => {
  if (settings.entitlementId === '')
    throw new Error('RevenueCat is not configured for this Worker.')
  const made = await ask(settings, '', { id: athleteId })
  if (made.outcome !== 'answered') return made
  // 409 is a customer it already has.
  if (!made.response.ok && made.response.status !== 409)
    throw new RevenueCatRefused(made.response.status)
  const granted = await ask(
    settings,
    `/${encodeURIComponent(athleteId)}/actions/grant_entitlement`,
    { entitlement_id: settings.entitlementId, expires_at: until.getTime() }
  )
  if (granted.outcome !== 'answered') return granted
  if (!granted.response.ok) throw new RevenueCatRefused(granted.response.status)
  return { outcome: 'granted' }
}
