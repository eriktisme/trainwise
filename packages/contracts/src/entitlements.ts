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

/**
 * Whether the Athlete has access to all of TrainWise, as the server knows it
 * from RevenueCat. An Athlete who never had one gets one that is not active,
 * never null.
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
  /** Whether the store will renew it when its period ends; false once the Athlete cancelled, though access goes on until `endsAt`. */
  renews: z.boolean(),
  /** Whether the Athlete ever had a free trial, on either store, so no second one is offered. */
  hadTrial: z.boolean(),
})

export type Entitlement = z.infer<typeof Entitlement>

/** How long access goes on past its end, so a renewal still on its way from the store does not cut off an Athlete who paid. */
export const ACCESS_LEEWAY_MS = 60 * 60 * 1000

/** Whether an end date, with its leeway, has passed; the server and the phone both ask this. */
export const endHasPassed = (
  endsAt: Entitlement['endsAt'],
  now: Date
): boolean =>
  endsAt !== null && Date.parse(endsAt) + ACCESS_LEEWAY_MS <= now.getTime()

/**
 * Whether the Athlete had access and it ended, which makes TrainWise
 * read-only; one who never had access has not lapsed. One the store renews
 * goes on until the server says it ended, since a phone without signal
 * cannot know that it was renewed.
 */
export const hasLapsed = (
  { active, endsAt, renews }: Pick<Entitlement, 'active' | 'endsAt' | 'renews'>,
  now: Date
): boolean =>
  endsAt !== null && (!active || (!renews && endHasPassed(endsAt, now)))
