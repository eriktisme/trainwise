import { type Context, Hono } from 'hono'

import {
  type Customer,
  MANAGEMENT_URLS,
  type SubscriberState,
  type SubscriberStore,
} from './app'
import { type Product, PRODUCTS } from './products'

/** What happened to a subscription in its store. */
export interface SubscriptionChange {
  readonly state: SubscriberState
  readonly product: Product
  readonly store?: SubscriberStore
}

interface Transaction {
  readonly productId?: string
  readonly originalTransactionId?: string
  readonly originalPurchaseDate?: number
  readonly purchaseDate?: number
  /** 1 is an introductory offer, which is the free trial. */
  readonly offerType?: number
}

// The packages step 8i of first_deploy.md makes.
const OFFERINGS = {
  default: { $rc_annual: 'trainwise.yearly', $rc_monthly: 'trainwise.monthly' },
  waitlist: { $rc_annual: 'trainwise.yearly' },
} as const

const at = (ms: number): string =>
  new Date(ms).toISOString().replace(/\.\d+/, '')

const subscriberBody = (id: string, { firstSeen, subscriptions }: Customer) => {
  const bought = subscriptions.flatMap((subscription) =>
    subscription.product === null
      ? []
      : [{ ...subscription, product: subscription.product }]
  )
  const running = subscriptions.findLast(
    ({ accessEndsAt }) => accessEndsAt > Date.now()
  )
  return {
    request_date: at(Date.now()),
    request_date_ms: Date.now(),
    subscriber: {
      original_app_user_id: id,
      first_seen: at(firstSeen),
      subscriptions: Object.fromEntries(
        bought.map((subscription) => [
          subscription.product,
          {
            store: subscription.store,
            period_type: subscription.isTrial ? 'trial' : 'normal',
            purchase_date: at(subscription.periodStartsAt),
            expires_date: at(subscription.accessEndsAt),
            unsubscribe_detected_at: subscription.isCancelled
              ? at(subscription.periodStartsAt)
              : null,
            is_sandbox: true,
            ownership_type: 'PURCHASED',
          },
        ])
      ),
      management_url:
        running === undefined || running.product === null
          ? null
          : MANAGEMENT_URLS[running.store],
      non_subscriptions: {},
      entitlements:
        running === undefined
          ? {}
          : {
              trainwise: {
                product_identifier: running.product ?? 'rc_promo_trainwise',
                purchase_date: at(running.periodStartsAt),
                expires_date: at(running.accessEndsAt),
              },
            },
    },
  }
}

const isProduct = (id: string | undefined): id is Product =>
  id !== undefined && id in PRODUCTS

const decoded = (base64: string | undefined): unknown => {
  try {
    return JSON.parse(Buffer.from(base64 ?? '', 'base64').toString())
  } catch {
    return undefined
  }
}

/*
 * The newest transaction in the receipt the SDK makes on a simulator, which
 * holds StoreKit's signed ones. The fake trusts them unchecked, as it only
 * ever meets the simulator's.
 */
const newestIn = (receipt: string | undefined): Transaction | undefined =>
  (
    (decoded(receipt) as { transactions?: string[] } | undefined)
      ?.transactions ?? []
  )
    .map((signed) => decoded(signed.split('.')[1]) as Transaction | undefined)
    .filter((transaction) => transaction !== undefined)
    .toSorted((a, b) => (a.purchaseDate ?? 0) - (b.purchaseDate ?? 0))
    .at(-1)

const NOBODY = { message: 'Nobody is signed in to the app.' }

/** Stands in for the API RevenueCat's SDK calls from the app, reached through its proxy URL. */
export const sdkRoutes = (
  customerOf: (id: string) => Customer,
  change: (id: string, to: SubscriptionChange) => Promise<void>,
  isBlocked: (id: string) => boolean
) => {
  const app = new Hono()
  const owners = new Map<string, string>()
  let inApp: string | undefined
  const subscriber = (c: Context, id: string) =>
    c.json(subscriberBody(id, customerOf(id)))

  // Every request that names an erased Athlete, the next person's sign-in after them included.
  app.use('*', async (c, next) => {
    const body =
      c.req.method === 'POST'
        ? await c.req
            .json<{ app_user_id?: string; new_app_user_id?: string }>()
            .catch(() => undefined)
        : undefined
    const named = [
      c.req.path.match(/\/subscribers\/([^/]+)/)?.[1],
      body?.app_user_id,
      body?.new_app_user_id,
    ]
    return named.some((id) => id !== undefined && isBlocked(id))
      ? c.json({ code: 7225, message: 'This customer is blocked.' }, 403)
      : next()
  })

  app.get('/subscribers/:id', (c) => {
    inApp = c.req.param('id')
    return subscriber(c, inApp)
  })

  app.post('/subscribers/identify', async (c) =>
    subscriber(
      c,
      (await c.req.json<{ new_app_user_id: string }>()).new_app_user_id
    )
  )

  app.get('/subscribers/:id/offerings', (c) =>
    c.json({
      current_offering_id: 'default',
      offerings: Object.entries(OFFERINGS).map(([identifier, packages]) => ({
        identifier,
        description: identifier,
        metadata: {},
        packages: Object.entries(packages).map(([name, product]) => ({
          identifier: name,
          platform_product_identifier: product,
        })),
      })),
    })
  )

  app.get('/product_entitlement_mapping', (c) =>
    c.json({
      product_entitlement_mapping: Object.fromEntries(
        Object.keys(PRODUCTS).map((product) => [
          product,
          { product_identifier: product, entitlements: ['trainwise'] },
        ])
      ),
    })
  )

  app.post('/receipts', async (c) => {
    const { app_user_id: id, fetch_token: token } = await c.req.json<{
      app_user_id: string
      fetch_token?: string
    }>()
    const newest = newestIn(token)
    // A restore on a phone that bought nothing.
    if (newest === undefined) return subscriber(c, id)
    const { productId, originalTransactionId, originalPurchaseDate } = newest
    if (!isProduct(productId))
      return c.json({ code: 7103, message: 'The receipt is not valid.' }, 400)
    // A simulator numbers its purchases from 0 again once the StoreKit file is reset, so the date tells them apart.
    const bought = `${originalTransactionId} ${originalPurchaseDate}`
    const owner = owners.get(bought)
    // As the project's restore setting has it: an active subscription stays with whoever bought it.
    if (
      owner !== undefined &&
      owner !== id &&
      customerOf(owner).subscriptions.some(
        ({ accessEndsAt }) => accessEndsAt > Date.now()
      )
    )
      return c.json(
        { code: 7102, message: 'The receipt belongs to another customer.' },
        400
      )
    // The SDK sends a transaction again on a restore, which buys nothing new.
    if (owner !== id) {
      owners.set(bought, id)
      await change(id, {
        product: productId,
        state: newest.offerType === 1 ? 'trial' : 'active',
      })
    }
    return subscriber(c, id)
  })

  // For Maestro's flows, both for whoever the app last signed in, without the App Store: a trial, or any state.
  app.post('/_fake/trial', async (c) => {
    if (inApp === undefined) return c.json(NOBODY, 409)
    await change(inApp, { product: 'trainwise.yearly', state: 'trial' })
    return c.body(null, 204)
  })

  app.post('/_fake/subscription', async (c) => {
    if (inApp === undefined) return c.json(NOBODY, 409)
    await change(inApp, await c.req.json<SubscriptionChange>())
    return c.body(null, 204)
  })

  // Attributes, attribution and events, which nothing here reads.
  app.post('*', (c) => c.json({}))

  return app
}
