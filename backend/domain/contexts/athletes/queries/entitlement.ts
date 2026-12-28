import type { Entitlement } from '@repo/contracts'
import { eq, lte, not, or } from 'drizzle-orm'

import type { AthleteScope, Transaction } from '@/domain/db/connection'
import { betaEndsAt, type LaunchSettings } from '@/domain/platform/launch'
import { isoInstant } from '@/domain/platform/time-zone'

import { entitlements } from '../adapters/tables'

const NONE: Entitlement = {
  active: false,
  endsAt: null,
  kind: null,
  store: null,
  billing: null,
  renews: false,
  hadTrial: false,
}

/** What RevenueCat last said of the Athlete, as of `now`, without the access beta testers have; one whose end has passed is not active. */
export const storedEntitlementOf = async (
  { tx, athleteId }: AthleteScope,
  now = new Date()
): Promise<Entitlement> => {
  const [row] = await tx
    .select({
      active: entitlements.active,
      endsAt: entitlements.endsAt,
      kind: entitlements.kind,
      store: entitlements.store,
      billing: entitlements.billing,
      renews: entitlements.renews,
      hadTrial: entitlements.hadTrial,
    })
    .from(entitlements)
    .where(eq(entitlements.athleteId, athleteId))
  if (row === undefined) return NONE
  const active = row.active && (row.endsAt === null || row.endsAt > now)
  return {
    ...row,
    active,
    endsAt: row.endsAt === null ? null : isoInstant(row.endsAt),
    kind: active ? row.kind : null,
    renews: active && row.renews,
  }
}

/** The Athlete's Entitlement at `now`: their own while it is active, or until launch a beta tester's. */
export const entitlementOf = async (
  athlete: AthleteScope,
  launch: LaunchSettings,
  now = new Date()
): Promise<Entitlement> => {
  const stored = await storedEntitlementOf(athlete, now)
  const betaEnds = betaEndsAt(launch, now)
  if (stored.active || betaEnds === undefined) return stored
  return {
    active: true,
    endsAt: isoInstant(betaEnds),
    kind: 'granted',
    store: null,
    billing: null,
    renews: false,
    hadTrial: stored.hadTrial,
  }
}

/** Whether the Athlete has access to all of TrainWise at `now`; the one question to ask before doing something only access allows. */
export const hasAccess = async (
  athlete: AthleteScope,
  launch: LaunchSettings,
  now = new Date()
): Promise<boolean> => (await entitlementOf(athlete, launch, now)).active

/** As trainwise_jobs: every real Athlete RevenueCat knows whose stored Entitlement gives no access at `now`. */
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
