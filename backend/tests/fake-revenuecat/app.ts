import { Hono } from 'hono'

import { type Product, PRODUCTS } from './products'
import { sdkRoutes, type SubscriptionChange } from './sdk'

export { PRODUCTS } from './products'

/** The secret API key the fake answers to; never a real RevenueCat key. */
export const FAKE_REVENUECAT_KEY = 'sk_local_only'

/** The signing secret of the fake's webhooks; deployed, RevenueCat makes it. */
export const FAKE_REVENUECAT_WEBHOOK_SECRET =
  'local-only-revenuecat-webhook-secret'

export const FAKE_REVENUECAT_PROJECT = 'projlocal'

/** What webhooks call the entitlement; the REST API names it by `ENTITLEMENT_ID`. */
export const ENTITLEMENT = 'trainwise'
export const ENTITLEMENT_ID = 'entltrainwise'

export type SubscriberState =
  | 'trial'
  | 'active'
  | 'cancelled'
  | 'renewed early'
  | 'in grace period'
  | 'expired'
  | 'refunded'

export type SubscriberStore = 'app_store' | 'play_store'

export const MANAGEMENT_URLS = {
  app_store: 'https://apps.apple.com/account/subscriptions',
  play_store: 'https://play.google.com/store/account/subscriptions',
} as const

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const TRIAL_DAYS = 14
// One of the lengths App Store Connect offers.
const GRACE_DAYS = 16

interface Subscription {
  readonly id: string
  /** Null for a granted entitlement, which RevenueCat also lists as a subscription. */
  readonly product: Product | null
  readonly store: SubscriberStore
  /** Bought in the store's test environment. */
  readonly isSandbox: boolean
  /** Whether its next renewal is turned off, though access goes on. */
  readonly isCancelled: boolean
  readonly isTrial: boolean
  readonly startsAt: number
  readonly periodStartsAt: number
  readonly periodEndsAt: number
  /** Later than the period's end only in a grace period. */
  readonly accessEndsAt: number
  /** Set once the store has charged for the period after this one. */
  readonly nextPeriodEndsAt?: number
  readonly revenue: number
  readonly transactionId: string
}

type WebhookEvent = Readonly<Record<string, unknown>> & {
  readonly type: string
}

export interface Customer {
  readonly firstSeen: number
  subscriptions: readonly Subscription[]
  isBeingDeleted: boolean
  /** What the last state set is announced with, kept so a second delivery repeats its IDs. */
  events: readonly WebhookEvent[]
}

const newId = (prefix: string): string =>
  `${prefix}${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`

const subscriptionIn = (
  state: SubscriberState,
  product: Product,
  store: SubscriberStore,
  isSandbox: boolean,
  before: Subscription | undefined,
  now: number
): Subscription => {
  const isEarly = state === 'renewed early'
  const isTrial =
    state === 'trial' ||
    ((isEarly || state === 'cancelled') && before?.isTrial === true)
  const days = isTrial ? TRIAL_DAYS : PRODUCTS[product].days
  const isOver = state === 'expired' || state === 'in grace period'
  // Apple charges up to a day before the period ends.
  const periodStartsAt = isEarly
    ? now - days * DAY_MS + 12 * HOUR_MS
    : now - (isOver ? days + 1 : 1) * DAY_MS
  const periodEndsAt =
    state === 'refunded' ? now : periodStartsAt + days * DAY_MS
  // RevenueCat makes a new subscription after a lapse, and when a paid one changes product.
  const isSame =
    before !== undefined &&
    before.accessEndsAt > now &&
    (before.isTrial || before.product === product)
  const hadTrial = !isTrial && (before === undefined || isSame)
  return {
    id: isSame ? before.id : newId('sub'),
    product,
    store,
    isSandbox,
    isCancelled: state === 'cancelled',
    isTrial,
    startsAt: hadTrial ? periodStartsAt - TRIAL_DAYS * DAY_MS : periodStartsAt,
    periodStartsAt,
    periodEndsAt,
    accessEndsAt:
      state === 'in grace period'
        ? periodEndsAt + GRACE_DAYS * DAY_MS
        : periodEndsAt,
    nextPeriodEndsAt: isEarly
      ? periodEndsAt + PRODUCTS[product].days * DAY_MS
      : undefined,
    revenue: isTrial || state === 'refunded' ? 0 : PRODUCTS[product].price,
    transactionId: String(now),
  }
}

const eventsFor = (
  state: SubscriberState,
  appUserId: string,
  product: Product,
  subscription: Subscription,
  before: Subscription | undefined,
  now: number
): readonly WebhookEvent[] => {
  const event = (
    type: string,
    price: number,
    fields: Readonly<Record<string, unknown>> = {}
  ): WebhookEvent => ({
    type,
    id: crypto.randomUUID(),
    app_id: 'app_local_only',
    event_timestamp_ms: now,
    app_user_id: appUserId,
    original_app_user_id: appUserId,
    aliases: [appUserId],
    subscriber_attributes: {},
    product_id: product,
    period_type: subscription.isTrial ? 'TRIAL' : 'NORMAL',
    purchased_at_ms: subscription.periodStartsAt,
    expiration_at_ms: subscription.periodEndsAt,
    environment: subscription.isSandbox ? 'SANDBOX' : 'PRODUCTION',
    entitlement_id: null,
    entitlement_ids: [ENTITLEMENT],
    presented_offering_id: 'default',
    transaction_id: subscription.transactionId,
    original_transaction_id: subscription.transactionId,
    is_family_share: false,
    country_code: 'US',
    store: subscription.store.toUpperCase(),
    currency: 'USD',
    price,
    price_in_purchased_currency: price,
    tax_percentage: 0,
    commission_percentage: 0.15,
    takehome_percentage: 0.85,
    offer_code: null,
    ...fields,
  })
  const { price } = PRODUCTS[product]
  const events: Readonly<Record<SubscriberState, readonly WebhookEvent[]>> = {
    trial: [event('INITIAL_PURCHASE', 0)],
    active: [
      event('RENEWAL', price, {
        is_trial_conversion: before?.isTrial === true,
      }),
    ],
    cancelled: [event('CANCELLATION', 0, { cancel_reason: 'UNSUBSCRIBE' })],
    'renewed early': [
      event('RENEWAL', price, {
        period_type: 'NORMAL',
        is_trial_conversion: subscription.isTrial,
        purchased_at_ms: subscription.periodEndsAt,
        expiration_at_ms: subscription.nextPeriodEndsAt,
      }),
    ],
    // RevenueCat sends both at once, though access goes on until the grace period ends.
    'in grace period': [
      event('BILLING_ISSUE', 0, {
        grace_period_expiration_at_ms: subscription.accessEndsAt,
      }),
      event('CANCELLATION', 0, { cancel_reason: 'BILLING_ERROR' }),
    ],
    expired: [
      event('EXPIRATION', 0, {
        expiration_reason:
          before !== undefined && before.accessEndsAt > before.periodEndsAt
            ? 'BILLING_ERROR'
            : 'UNSUBSCRIBE',
      }),
    ],
    refunded: [
      event('CANCELLATION', -price, { cancel_reason: 'CUSTOMER_SUPPORT' }),
    ],
  }
  return events[state]
}

const listOf = <T>(
  url: string,
  items: readonly T[],
  nextPage: string | null = null
) => ({ object: 'list', items, next_page: nextPage, url })

const customerPath = (id: string): string =>
  `/v2/projects/${FAKE_REVENUECAT_PROJECT}/customers/${encodeURIComponent(id)}`

const customerBody = (id: string, { firstSeen, subscriptions }: Customer) => {
  const accessEndsAt = Math.max(
    0,
    ...subscriptions.map((subscription) => subscription.accessEndsAt)
  )
  return {
    object: 'customer',
    id,
    project_id: FAKE_REVENUECAT_PROJECT,
    first_seen_at: firstSeen,
    last_seen_at: firstSeen,
    last_seen_app_version: null,
    last_seen_country: null,
    last_seen_platform: null,
    last_seen_platform_version: null,
    active_entitlements: listOf(
      `${customerPath(id)}/active_entitlements`,
      accessEndsAt > Date.now()
        ? [
            {
              object: 'customer.active_entitlement',
              entitlement_id: ENTITLEMENT_ID,
              expires_at: accessEndsAt,
            },
          ]
        : []
    ),
  }
}

const statusOf = (
  { isTrial, periodEndsAt, accessEndsAt }: Subscription,
  now: number
) => {
  if (accessEndsAt <= now) return 'expired'
  if (periodEndsAt <= now) return 'in_grace_period'
  return isTrial ? 'trialing' : 'active'
}

const renewalOf = (
  { product, isCancelled, nextPeriodEndsAt }: Subscription,
  status: string
) => {
  if (product === null || isCancelled || status === 'expired')
    return 'will_not_renew'
  return nextPeriodEndsAt === undefined ? 'will_renew' : 'has_already_renewed'
}

const subscriptionBody = (customerId: string, subscription: Subscription) => {
  const { id, product, periodEndsAt, nextPeriodEndsAt, revenue } = subscription
  const status = statusOf(subscription, Date.now())
  const isGranted = product === null
  return {
    object: 'subscription',
    id,
    customer_id: customerId,
    original_customer_id: customerId,
    product_id: isGranted ? null : PRODUCTS[product].id,
    starts_at: subscription.startsAt,
    current_period_starts_at: subscription.periodStartsAt,
    current_period_ends_at: periodEndsAt,
    ends_at: nextPeriodEndsAt ?? periodEndsAt,
    gives_access: status !== 'expired',
    pending_payment: status === 'in_grace_period',
    auto_renewal_status: renewalOf(subscription, status),
    status,
    total_revenue_in_usd: {
      currency: 'USD',
      gross: revenue,
      commission: 0,
      tax: 0,
      proceeds: revenue,
    },
    presented_offering_id: null,
    entitlements: listOf(
      `/v2/projects/${FAKE_REVENUECAT_PROJECT}/subscriptions/${id}/entitlements`,
      [
        {
          object: 'entitlement',
          state: 'active',
          project_id: FAKE_REVENUECAT_PROJECT,
          id: ENTITLEMENT_ID,
          lookup_key: ENTITLEMENT,
          display_name: 'TrainWise',
          created_at: 0,
        },
      ]
    ),
    environment: subscription.isSandbox ? 'sandbox' : 'production',
    store: isGranted ? 'promotional' : subscription.store,
    store_subscription_identifier: subscription.transactionId,
    ownership: 'purchased',
    management_url: isGranted ? null : MANAGEMENT_URLS[subscription.store],
  }
}

const errorBody = (type: string, message: string) => ({
  type,
  message,
  retryable: false,
  doc_url: `https://errors.rev.cat/${type.replaceAll('_', '-')}`,
})

const customerMissing = errorBody('resource_missing', 'Customer not found.')

/** The X-RevenueCat-Webhook-Signature header, over the exact bytes of the body. */
const signatureOf = async (body: string, secret: string): Promise<string> => {
  const sentAt = Math.floor(Date.now() / 1000)
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const signed = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, encoder.encode(`${sentAt}.${body}`))
  )
  const hex = [...signed]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
  return `t=${sentAt},v1=${hex}`
}

/** Stands in for RevenueCat's REST API v2 and its webhooks, so nothing local or in a test ever reaches it. */
export const fakeRevenueCat = () => {
  const customers = new Map<string, Customer>()
  const blocked = new Set<string>()
  let failure: { status: 429 | 503; retryAfter: string } | undefined
  const app = new Hono()
  let webhooksTo: string | undefined

  const customerOf = (appUserId: string): Customer => {
    const customer = customers.get(appUserId) ?? {
      firstSeen: Date.now(),
      subscriptions: [],
      isBeingDeleted: false,
      events: [],
    }
    customers.set(appUserId, customer)
    return customer
  }

  app.get('/health', (c) => c.json({ status: 'ok' }))

  app.use('/v2/projects/:project/*', async (c, next) => {
    if (c.req.header('Authorization') !== `Bearer ${FAKE_REVENUECAT_KEY}`)
      return c.json(errorBody('authentication_error', 'Invalid API key.'), 401)
    if (c.req.param('project') !== FAKE_REVENUECAT_PROJECT)
      return c.json(
        errorBody('authorization_error', 'The API key is for another project.'),
        403
      )
    if (failure !== undefined) {
      const { status, retryAfter } = failure
      failure = undefined
      return c.json(errorBody('server_error', 'Try again later.'), status, {
        'Retry-After': retryAfter,
      })
    }
    return next()
  })

  app.post('/v2/projects/:project/customers', async (c) => {
    const { id } = await c.req.json<{ id: string }>()
    if (blocked.has(id))
      return c.json(
        errorBody('unprocessable_entity_error', 'Customer is blocked.'),
        422
      )
    if (customers.has(id))
      return c.json(
        errorBody('resource_already_exists', 'Customer already exists.'),
        409
      )
    return c.json(customerBody(id, customerOf(id)), 201)
  })

  app.get('/v2/projects/:project/customers/:id', (c) => {
    const id = c.req.param('id')
    const customer = customers.get(id)
    if (customer === undefined) return c.json(customerMissing, 404)
    // RevenueCat queues a deletion, so the first read after one still finds the customer.
    if (customer.isBeingDeleted) customers.delete(id)
    return c.json(customerBody(id, customer))
  })

  // Deletes the customer, if any, and never makes one for the ID again.
  app.post('/v2/projects/:project/customers/blocked_customers/:id', (c) => {
    const id = c.req.param('id')
    if (blocked.has(id))
      return c.json(
        errorBody('resource_already_exists', 'Customer is already blocked.'),
        409
      )
    blocked.add(id)
    const customer = customers.get(id)
    if (customer !== undefined) customer.isBeingDeleted = true
    return c.json({ object: 'blocked_customer', id })
  })

  app.get('/v2/projects/:project/customers/:id/subscriptions', (c) => {
    const id = c.req.param('id')
    const customer = customers.get(id)
    if (customer === undefined) return c.json(customerMissing, 404)
    const { subscriptions } = customer
    const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') ?? 20)))
    const after = c.req.query('starting_after')
    const start = subscriptions.findIndex((item) => item.id === after) + 1
    const page = subscriptions.slice(start, start + limit)
    const url = `${customerPath(id)}/subscriptions`
    return c.json(
      listOf(
        url,
        page.map((subscription) => subscriptionBody(id, subscription)),
        start + limit < subscriptions.length
          ? `${url}?starting_after=${page.at(-1)?.id}&limit=${limit}`
          : null
      )
    )
  })

  app.post(
    '/v2/projects/:project/customers/:id/actions/grant_entitlement',
    async (c) => {
      const id = c.req.param('id')
      const { entitlement_id: entitlementId, expires_at: endsAt } =
        await c.req.json<{ entitlement_id?: string; expires_at?: number }>()
      const now = Date.now()
      if (endsAt === undefined || endsAt <= now)
        return c.json(
          {
            ...errorBody('parameter_error', 'expires_at must be in the future'),
            param: 'expires_at',
          },
          400
        )
      const customer = customers.get(id)
      if (customer === undefined) return c.json(customerMissing, 404)
      if (entitlementId !== ENTITLEMENT_ID)
        return c.json(
          errorBody('resource_missing', 'Entitlement not found.'),
          404
        )
      // RevenueCat ignores a grant that ends within two hours of an earlier one.
      const isRepeat = customer.subscriptions.some(
        ({ product, accessEndsAt }) =>
          product === null && Math.abs(accessEndsAt - endsAt) < 2 * HOUR_MS
      )
      if (!isRepeat)
        customer.subscriptions = [
          ...customer.subscriptions,
          {
            id: newId('sub'),
            product: null,
            store: 'app_store',
            isSandbox: false,
            isCancelled: false,
            isTrial: false,
            startsAt: now,
            periodStartsAt: now,
            periodEndsAt: endsAt,
            accessEndsAt: endsAt,
            revenue: 0,
            transactionId: crypto.randomUUID(),
          },
        ]
      return c.json(customerBody(id, customer), 201)
    }
  )

  const setState = (
    id: string,
    state: SubscriberState,
    product: Product,
    store: SubscriberStore = 'app_store',
    isSandbox = false
  ): Customer => {
    const customer = customerOf(id)
    const now = Date.now()
    const before = customer.subscriptions.findLast(
      (subscription) => subscription.product !== null
    )
    const subscription = subscriptionIn(
      state,
      product,
      store,
      isSandbox,
      before,
      now
    )
    customer.subscriptions = [
      ...customer.subscriptions
        .filter(({ id: subscriptionId }) => subscriptionId !== subscription.id)
        // One subscription group, so a new subscription ends the one before it.
        .map((other) =>
          other === before
            ? {
                ...other,
                periodEndsAt: Math.min(other.periodEndsAt, now),
                accessEndsAt: Math.min(other.accessEndsAt, now),
              }
            : other
        ),
      subscription,
    ]
    customer.events = eventsFor(state, id, product, subscription, before, now)
    return customer
  }

  // For tests: the next request to the API fails with this status and Retry-After.
  app.post('/_fake/revenuecat/fail', async (c) => {
    failure = await c.req.json()
    return c.json({})
  })

  // For tests: puts a customer's store subscription in a state, without telling anyone.
  app.post('/_fake/revenuecat/subscribers/:id', async (c) => {
    if (blocked.has(c.req.param('id')))
      return c.json({ message: 'This customer is blocked.' }, 409)
    const {
      state,
      product = 'trainwise.monthly',
      sandbox,
    } = await c.req.json<{
      state: SubscriberState
      product?: Product
      sandbox?: boolean
    }>()
    const id = c.req.param('id')
    return c.json(
      customerBody(id, setState(id, state, product, undefined, sandbox))
    )
  })

  const announce = async (
    to: string,
    events: readonly WebhookEvent[],
    secret: string
  ) => {
    const sent: { type: string; status: number }[] = []
    for (const event of events) {
      const body = JSON.stringify({ api_version: '1.0', event })
      const response = await fetch(to, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-RevenueCat-Webhook-Signature': await signatureOf(body, secret),
        },
        body,
      })
      sent.push({ type: event.type, status: response.status })
    }
    return sent
  }

  /*
   * For tests: sends the webhooks for the state last set, to the URL given,
   * and answers how each was answered. Sending again repeats their IDs, as
   * RevenueCat's retries do.
   */
  app.post('/_fake/revenuecat/webhooks/send', async (c) => {
    const {
      to,
      id,
      secret = FAKE_REVENUECAT_WEBHOOK_SECRET,
    } = await c.req.json<{ to: string; id: string; secret?: string }>()
    const events = customers.get(id)?.events ?? []
    if (events.length === 0)
      return c.json({ message: 'Set a state for this subscriber first.' }, 409)
    return c.json({ sent: await announce(to, events, secret) })
  })

  // Where a purchase in the app is announced, which dev-env sets once the API runs.
  app.post('/_fake/revenuecat/webhooks/to', async (c) => {
    webhooksTo = (await c.req.json<{ to: string }>()).to
    return c.body(null, 204)
  })

  const change = async (
    id: string,
    { state, product, store }: SubscriptionChange
  ) => {
    // As the SDK says of every purchase here.
    const { events } = setState(id, state, product, store, true)
    if (webhooksTo !== undefined)
      // RevenueCat takes a purchase whether or not its webhook arrives.
      await announce(webhooksTo, events, FAKE_REVENUECAT_WEBHOOK_SECRET).catch(
        () => undefined
      )
  }

  app.route(
    '/v1',
    sdkRoutes(customerOf, change, (id) => blocked.has(id))
  )

  return app
}
