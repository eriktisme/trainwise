import { z } from 'zod'

/** What an Entitlement comes from; `granted` is days TrainWise gave, such as to a beta tester. */
export const EntitlementKind = z.enum([
  'trial',
  'paid',
  'grace period',
  'granted',
])

export type EntitlementKind = z.infer<typeof EntitlementKind>

/** The store a subscription was bought in; `other` is any the app does not sell through. */
export const EntitlementStore = z.enum(['app store', 'play store', 'other'])

export type EntitlementStore = z.infer<typeof EntitlementStore>

/** How often the store bills a subscription. */
export const EntitlementBilling = z.enum(['monthly', 'yearly'])

export type EntitlementBilling = z.infer<typeof EntitlementBilling>

/**
 * Whether the Athlete has access to all of TrainWise, as the server decides:
 * from what RevenueCat says of their subscription, or without one while
 * TrainWise gives it, as to everyone before launch. An Athlete who never had
 * access gets one that is not active, never null.
 */
export const Entitlement = z.object({
  /** Whether they had access when the API answered; a phone that kept it checks `endsAt` too. */
  active: z.boolean(),
  /** When access ends, or ended, without its leeway; null when it never began, or while active when it has no end. */
  endsAt: z.iso.datetime().nullable(),
  /** Null while not active, since what it was then is not known for sure. */
  kind: EntitlementKind.nullable(),
  /** The store of the current subscription, or of the last one; null for a granted one, and with none. */
  store: EntitlementStore.nullable(),
  /** Of the current subscription, a trial's included, or of the last one; null for a granted one, with none, and for a product TrainWise does not know. Left out by an older API. */
  billing: EntitlementBilling.nullable().optional(),
  /** Whether the store will renew it when its period ends; false once the Athlete cancelled, though access goes on until `endsAt`. */
  renews: z.boolean(),
  /** Whether the Athlete ever had a free trial, on either store, so no second one is offered. */
  hadTrial: z.boolean(),
})

export type Entitlement = z.infer<typeof Entitlement>

/** How long access goes on past its end, so a renewal still on its way from the store does not cut off an Athlete who paid. */
export const ACCESS_LEEWAY_MS = 60 * 60 * 1000

/** Whether access has passed its end, with the leeway where a store may renew it, never for days TrainWise gave; the server and the phone both ask this. */
export const endHasPassed = (
  { endsAt, store }: Pick<Entitlement, 'endsAt' | 'store'>,
  now: Date
): boolean =>
  endsAt !== null &&
  Date.parse(endsAt) + (store === null ? 0 : ACCESS_LEEWAY_MS) <= now.getTime()

/** What ended: a subscription, or free time TrainWise gave, such as a beta tester's until launch day. */
export type AccessEnded = 'subscription ended' | 'free time ended'

/**
 * What ended, for an Athlete who had access and no longer does, which makes
 * TrainWise read-only; undefined with access, and for one who never had it.
 * One the store renews, or whose failed payment it still tries, goes on until
 * the server says it ended, since a phone without signal cannot know whether
 * it was paid.
 */
export const accessEnded = (
  held: Pick<Entitlement, 'active' | 'endsAt' | 'kind' | 'store' | 'renews'>,
  now: Date
): AccessEnded | undefined => {
  if (held.endsAt === null) return undefined
  if (
    held.active &&
    (held.renews || held.kind === 'grace period' || !endHasPassed(held, now))
  )
    return undefined
  // Every subscription keeps its store once it ended; free time never had one.
  return held.store === null ? 'free time ended' : 'subscription ended'
}
