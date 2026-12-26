import { Hono } from 'hono'

/** The secret API key the fake answers to; never a real RevenueCat key. */
export const FAKE_REVENUECAT_KEY = 'sk_local_only'

/** The signing secret of the fake's webhooks; deployed, RevenueCat makes it. */
export const FAKE_REVENUECAT_WEBHOOK_SECRET =
  'local-only-revenuecat-webhook-secret'

export const ENTITLEMENT = 'trainwise'

const PRODUCTS = {
  'trainwise.monthly': { days: 30, price: 13.99 },
  'trainwise.yearly': { days: 365, price: 139.99 },
} as const

type Product = keyof typeof PRODUCTS

export type SubscriberState =
  | 'trial'
  | 'active'
  | 'in grace period'
  | 'expired'
  | 'refunded'

const DAY_MS = 24 * 60 * 60 * 1000
const TRIAL_DAYS = 14
// One of the lengths App Store Connect offers.
const GRACE_DAYS = 16

// RevenueCat's dates carry no milliseconds.
const iso = (ms: number): string =>
  new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z')

interface Subscription {
  readonly auto_resume_date: null
  readonly billing_issues_detected_at: string | null
  readonly expires_date: string
  readonly grace_period_expires_date: string | null
  readonly is_sandbox: boolean
  readonly original_purchase_date: string
  readonly ownership_type: 'PURCHASED'
  readonly period_type: 'normal' | 'trial'
  readonly price: { readonly amount: number; readonly currency: string }
  readonly purchase_date: string
  readonly refunded_at: string | null
  readonly store: 'app_store' | 'promotional'
  readonly store_transaction_id: string
  readonly unsubscribe_detected_at: string | null
}

type WebhookEvent = Readonly<Record<string, unknown>> & {
  readonly type: string
}

interface Customer {
  readonly firstSeen: string
  readonly subscriptions: Map<string, Subscription>
  /** What the last state set is announced with, kept so a second delivery repeats its IDs. */
  events: readonly WebhookEvent[]
}

const subscriptionIn = (
  state: SubscriberState,
  product: Product,
  now: number
): Subscription => {
  const isTrial = state === 'trial'
  const days = isTrial ? TRIAL_DAYS : PRODUCTS[product].days
  const isOver = state === 'expired' || state === 'in grace period'
  const purchasedAt = now - (isOver ? days + 1 : 1) * DAY_MS
  const expiresAt = state === 'refunded' ? now : purchasedAt + days * DAY_MS
  return {
    auto_resume_date: null,
    billing_issues_detected_at:
      state === 'in grace period' ? iso(expiresAt) : null,
    expires_date: iso(expiresAt),
    grace_period_expires_date:
      state === 'in grace period' ? iso(expiresAt + GRACE_DAYS * DAY_MS) : null,
    is_sandbox: false,
    original_purchase_date: iso(
      isTrial ? purchasedAt : purchasedAt - TRIAL_DAYS * DAY_MS
    ),
    ownership_type: 'PURCHASED',
    period_type: isTrial ? 'trial' : 'normal',
    price: {
      amount: isTrial ? 0 : PRODUCTS[product].price,
      currency: 'USD',
    },
    purchase_date: iso(purchasedAt),
    refunded_at: state === 'refunded' ? iso(now) : null,
    store: 'app_store',
    store_transaction_id: String(now),
    unsubscribe_detected_at: state === 'expired' ? iso(expiresAt) : null,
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
    period_type: subscription.period_type.toUpperCase(),
    purchased_at_ms: Date.parse(subscription.purchase_date),
    expiration_at_ms: Date.parse(subscription.expires_date),
    environment: 'PRODUCTION',
    entitlement_id: null,
    entitlement_ids: [ENTITLEMENT],
    presented_offering_id: 'default',
    transaction_id: subscription.store_transaction_id,
    original_transaction_id: subscription.store_transaction_id,
    is_family_share: false,
    country_code: 'US',
    store: 'APP_STORE',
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
        is_trial_conversion: before?.period_type === 'trial',
      }),
    ],
    // RevenueCat sends both at once, though access goes on until the grace period ends.
    'in grace period': [
      event('BILLING_ISSUE', 0, {
        grace_period_expiration_at_ms: Date.parse(
          subscription.grace_period_expires_date ?? ''
        ),
      }),
      event('CANCELLATION', 0, { cancel_reason: 'BILLING_ERROR' }),
    ],
    expired: [
      event('EXPIRATION', 0, {
        expiration_reason:
          before?.billing_issues_detected_at == null
            ? 'UNSUBSCRIBE'
            : 'BILLING_ERROR',
      }),
    ],
    refunded: [
      event('CANCELLATION', -price, { cancel_reason: 'CUSTOMER_SUPPORT' }),
    ],
  }
  return events[state]
}

const customerInfo = (appUserId: string, customer: Customer) => {
  const now = Date.now()
  // As RevenueCat does: of several purchases, the entitlement shows the one that ends last.
  const last = [...customer.subscriptions]
    .toSorted(([, a], [, b]) => (a.expires_date < b.expires_date ? 1 : -1))
    .at(0)
  const hasStoreSubscription = [...customer.subscriptions.values()].some(
    ({ store, expires_date, grace_period_expires_date }) =>
      store === 'app_store' &&
      Date.parse(grace_period_expires_date ?? expires_date) > now
  )
  return {
    request_date: iso(now),
    request_date_ms: now,
    subscriber: {
      entitlements:
        last === undefined
          ? {}
          : {
              [ENTITLEMENT]: {
                expires_date: last[1].expires_date,
                grace_period_expires_date: last[1].grace_period_expires_date,
                product_identifier: last[0],
                purchase_date: last[1].purchase_date,
              },
            },
      first_seen: customer.firstSeen,
      last_seen: customer.firstSeen,
      management_url: hasStoreSubscription
        ? 'https://apps.apple.com/account/subscriptions'
        : null,
      non_subscriptions: {},
      original_app_user_id: appUserId,
      original_application_version: null,
      original_purchase_date: null,
      other_purchases: {},
      subscriber_attributes: {},
      subscriptions: Object.fromEntries(customer.subscriptions),
    },
  }
}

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

/** Stands in for RevenueCat's REST API v1 and its webhooks, so nothing local or in a test ever reaches it. */
export const fakeRevenueCat = () => {
  const customers = new Map<string, Customer>()
  const app = new Hono()

  const customerOf = (appUserId: string): Customer => {
    const customer = customers.get(appUserId) ?? {
      firstSeen: iso(Date.now()),
      subscriptions: new Map<string, Subscription>(),
      events: [],
    }
    customers.set(appUserId, customer)
    return customer
  }

  app.get('/health', (c) => c.json({ status: 'ok' }))

  app.use('/v1/*', async (c, next) => {
    if (c.req.header('Authorization') !== `Bearer ${FAKE_REVENUECAT_KEY}`)
      return c.json({ code: 7225, message: 'Invalid API Key.' }, 401)
    return next()
  })

  // Reading a customer RevenueCat has never seen makes one.
  app.get('/v1/subscribers/:id', (c) => {
    const id = c.req.param('id')
    const status = customers.has(id) ? 200 : 201
    return c.json(customerInfo(id, customerOf(id)), status)
  })

  app.delete('/v1/subscribers/:id', (c) => {
    const id = c.req.param('id')
    if (!customers.delete(id)) return c.json({}, 404)
    return c.json({ app_user_id: id, deleted: true })
  })

  app.post(
    `/v1/subscribers/:id/entitlements/${ENTITLEMENT}/promotional`,
    async (c) => {
      const { end_time_ms: endsAt } = await c.req.json<{
        end_time_ms?: number
      }>()
      // RevenueCat also takes a duration, which it has deprecated.
      if (endsAt === undefined)
        return c.json({ message: 'Bad parameters end_time_ms' }, 400)
      const id = c.req.param('id')
      const customer = customerOf(id)
      const now = iso(Date.now())
      customer.subscriptions.set(`rc_promo_${ENTITLEMENT}_custom`, {
        auto_resume_date: null,
        billing_issues_detected_at: null,
        expires_date: iso(endsAt),
        grace_period_expires_date: null,
        is_sandbox: false,
        original_purchase_date: now,
        ownership_type: 'PURCHASED',
        period_type: 'normal',
        price: { amount: 0, currency: 'USD' },
        purchase_date: now,
        refunded_at: null,
        store: 'promotional',
        store_transaction_id: crypto.randomUUID(),
        unsubscribe_detected_at: null,
      })
      return c.json(customerInfo(id, customer), 201)
    }
  )

  // For tests: puts a customer's store subscription in a state, without telling anyone.
  app.post('/_fake/revenuecat/subscribers/:id', async (c) => {
    const { state, product = 'trainwise.monthly' } = await c.req.json<{
      state: SubscriberState
      product?: Product
    }>()
    const id = c.req.param('id')
    const customer = customerOf(id)
    const now = Date.now()
    const before = [...customer.subscriptions].find(
      ([, { store }]) => store === 'app_store'
    )
    const subscription = subscriptionIn(state, product, now)
    // One subscription group, so a new product replaces the old one.
    if (before !== undefined) customer.subscriptions.delete(before[0])
    customer.subscriptions.set(product, subscription)
    customer.events = eventsFor(
      state,
      id,
      product,
      subscription,
      before?.[1],
      now
    )
    return c.json(customerInfo(id, customer))
  })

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
    return c.json({ sent })
  })

  return app
}
