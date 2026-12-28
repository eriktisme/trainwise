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
 * Whether the Athlete has access to all of TrainWise, as the server knows it
 * from RevenueCat. An Athlete who never had one gets one that is not active,
 * never null.
 */
export const Entitlement = z.object({
  /** Whether they had access when the API answered; a phone that kept it checks `endsAt` too. */
  active: z.boolean(),
  /** When access ends, or ended; null when it never began, or while active when it has no end. */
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
