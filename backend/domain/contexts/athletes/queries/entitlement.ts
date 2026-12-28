import { type Entitlement, endHasPassed, hasLapsed } from '@repo/contracts'
import { eq, lte, not, or } from 'drizzle-orm'

import type { AthleteScope, Transaction } from '@/domain/db/connection'
import { isoInstant } from '@/domain/platform/time-zone'

import { athletes, entitlements } from '../adapters/tables'

const NONE: Entitlement = {
  active: false,
  endsAt: null,
  kind: null,
  store: null,
  renews: false,
  hadTrial: false,
}

// Jobs never read one from RevenueCat, so without a stored one it counts as granted, and demos and tests keep the Coach.
const SYNTHETIC_ACCESS: Entitlement = { ...NONE, active: true, kind: 'granted' }

/** The Athlete's Entitlement at `now`; one whose end and its leeway have passed is not active, whatever RevenueCat last said. */
export const entitlementOf = async (
  { tx, athleteId }: AthleteScope,
  now = new Date()
): Promise<Entitlement> => {
  // One statement for both, since every Update asks this.
  const [found] = await tx
    .select({
      synthetic: athletes.synthetic,
      held: {
        active: entitlements.active,
        endsAt: entitlements.endsAt,
        kind: entitlements.kind,
        store: entitlements.store,
        renews: entitlements.renews,
        hadTrial: entitlements.hadTrial,
      },
    })
    .from(athletes)
    .leftJoin(entitlements, eq(entitlements.athleteId, athletes.id))
    .where(eq(athletes.id, athleteId))
  if (found === undefined) return NONE
  const { held, synthetic } = found
  if (held === null) return synthetic ? SYNTHETIC_ACCESS : NONE
  const endsAt = held.endsAt === null ? null : isoInstant(held.endsAt)
  const active = held.active && !endHasPassed(endsAt, now)
  return {
    ...held,
    active,
    endsAt,
    kind: active ? held.kind : null,
    renews: active && held.renews,
  }
}

/** Whether the Athlete has access to all of TrainWise at `now`; the one question to ask before doing something only access allows. */
export const hasAccess = async (
  athlete: AthleteScope,
  now = new Date()
): Promise<boolean> => (await entitlementOf(athlete, now)).active

/** Whether the Athlete had access and it ended by `now`, so TrainWise only shows them what it has; false for one who never had any. */
export const accessEnded = async (
  athlete: AthleteScope,
  now = new Date()
): Promise<boolean> => hasLapsed(await entitlementOf(athlete, now), now)

/** As trainwise_jobs: every real Athlete RevenueCat knows whose stored Entitlement is not active or ended by `now`, without the leeway, so a renewal is found as soon as it can be. */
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
