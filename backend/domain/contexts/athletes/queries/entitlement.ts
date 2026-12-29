import {
  type AccessEnded,
  accessEnded,
  type Entitlement,
  endHasPassed,
} from '@repo/contracts'
import { eq, lte, not, or } from 'drizzle-orm'

import type {
  AthleteScope,
  ConsoleScope,
  Transaction,
} from '@/domain/db/connection'
import {
  betaEndsAt,
  hasLaunched,
  type LaunchSettings,
} from '@/domain/platform/launch'
import { isoInstant } from '@/domain/platform/time-zone'

import { athletes, entitlements } from '../adapters/tables'

const NONE: Entitlement = {
  active: false,
  endsAt: null,
  kind: null,
  store: null,
  billing: null,
  renews: false,
  hadTrial: false,
}

// Jobs never read one from RevenueCat, so without a stored one it counts as granted, and demos and tests keep the Coach.
const SYNTHETIC_ACCESS: Entitlement = { ...NONE, active: true, kind: 'granted' }

// One statement for all of it, since every Update asks this.
const heldBy = async ({ tx, athleteId }: AthleteScope) => {
  const [found] = await tx
    .select({
      synthetic: athletes.synthetic,
      joinedAt: athletes.createdAt,
      stored: {
        active: entitlements.active,
        endsAt: entitlements.endsAt,
        kind: entitlements.kind,
        store: entitlements.store,
        billing: entitlements.billing,
        renews: entitlements.renews,
        hadTrial: entitlements.hadTrial,
      },
    })
    .from(athletes)
    .leftJoin(entitlements, eq(entitlements.athleteId, athletes.id))
    .where(eq(athletes.id, athleteId))
  return found
}

const asOf = (
  stored: NonNullable<Awaited<ReturnType<typeof heldBy>>>['stored'],
  now: Date
): Entitlement => {
  if (stored === null) return NONE
  const endsAt = stored.endsAt === null ? null : isoInstant(stored.endsAt)
  const active =
    stored.active && !endHasPassed({ endsAt, store: stored.store }, now)
  return {
    ...stored,
    active,
    endsAt,
    kind: active ? stored.kind : null,
    renews: active && stored.renews,
  }
}

/** What RevenueCat last said of the Athlete, as of `now`, without the access TrainWise gives itself; one whose end and its leeway have passed is not active. */
export const storedEntitlementOf = async (
  athlete: AthleteScope,
  now = new Date()
): Promise<Entitlement> => asOf((await heldBy(athlete))?.stored ?? null, now)

/**
 * The Athlete's Entitlement at `now`: their own while it is active, or until
 * launch a beta tester's. From launch day a beta tester who never subscribed
 * has free time that ended that day, so TrainWise is read-only for them too.
 */
export const entitlementOf = async (
  athlete: AthleteScope,
  launch: LaunchSettings,
  now = new Date()
): Promise<Entitlement> => {
  const held = await heldBy(athlete)
  // Another's, which row-level security never shows.
  if (held === undefined) return NONE
  const { stored, synthetic, joinedAt } = held
  if (stored === null && synthetic) return SYNTHETIC_ACCESS
  const own = asOf(stored, now)
  const betaEnds = betaEndsAt(launch, joinedAt)
  if (own.active || betaEnds === undefined) return own
  if (now >= betaEnds)
    return { ...own, endsAt: own.endsAt ?? isoInstant(betaEnds) }
  return {
    active: true,
    endsAt: isoInstant(betaEnds),
    kind: 'granted',
    store: null,
    billing: null,
    renews: false,
    hadTrial: own.hadTrial,
  }
}

/** Whether the Athlete has access to all of TrainWise at `now`; the one question to ask before doing something only access allows. */
export const hasAccess = async (
  athlete: AthleteScope,
  launch: LaunchSettings,
  now = new Date()
): Promise<boolean> => (await entitlementOf(athlete, launch, now)).active

/** Why TrainWise does not do for the Athlete what only access allows. */
export type NoAccess = AccessEnded | 'no subscription'

/** Why the Entitlement gives no access at `now`, or undefined while nothing is held back; one who never had access is held back only from launch day. */
export const noAccessBy = (
  entitlement: Entitlement,
  launch: LaunchSettings,
  now: Date
): NoAccess | undefined => {
  if (entitlement.active) return undefined
  return (
    accessEnded(entitlement, now) ??
    (hasLaunched(launch, now) ? 'no subscription' : undefined)
  )
}

/** As `noAccessBy`, for the Athlete: what to ask before calling the model, or working on their training on its own. */
export const whyNoAccess = async (
  athlete: AthleteScope,
  launch: LaunchSettings,
  now = new Date()
): Promise<NoAccess | undefined> =>
  noAccessBy(await entitlementOf(athlete, launch, now), launch, now)

/** As trainwise_jobs: every real Athlete with a stored Entitlement that gives no access at `now`, without the leeway, so a renewal is found as soon as it can be. */
export const athletesWithoutAccess = async (
  tx: Transaction,
  now: Date
): Promise<string[]> => {
  const rows = await tx
    .select({ athleteId: entitlements.athleteId })
    .from(entitlements)
    .where(or(not(entitlements.active), lte(entitlements.endsAt, now)))
  return rows.map(({ athleteId }) => athleteId)
}

/**
 * For the support console: when the access RevenueCat gave, bought or
 * granted, ended; null while it goes on or never began. An end not read again
 * since counts too, after the leeway a renewal has, which a granted one is
 * given as well, since the console may not read which it was.
 */
export const revenueCatAccessEndedAtOf = async (
  { tx, athleteId }: ConsoleScope,
  now: Date
): Promise<Date | null> => {
  const [stored] = await tx
    .select({ active: entitlements.active, endsAt: entitlements.endsAt })
    .from(entitlements)
    .where(eq(entitlements.athleteId, athleteId))
  if (stored === undefined || stored.endsAt === null) return null
  const endsAt = isoInstant(stored.endsAt)
  return stored.active && !endHasPassed({ endsAt, store: 'other' }, now)
    ? null
    : stored.endsAt
}
