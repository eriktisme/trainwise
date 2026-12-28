import { and, eq, isNull, lte, or, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { EntitlementRead } from '../domain/entitlement'
import { entitlements } from './tables'

/*
 * Only trainwise_mirror may write an Entitlement, so each of these takes
 * that role for the rest of the Athlete's transaction, which only the jobs
 * Worker's login may; a message is recorded before, since it cannot add one.
 */
const asMirror = ({ tx }: AthleteScope) =>
  tx.execute(sql`set local role trainwise_mirror`)

/** Keeps that RevenueCat knows the Athlete, so the nightly run reads them until they have access, and that they had a trial, when it says so. */
export const noteRevenueCatCustomer = async (
  athlete: AthleteScope,
  hadTrial: boolean
): Promise<void> => {
  await asMirror(athlete)
  await athlete.tx
    .insert(entitlements)
    .values({ athleteId: athlete.athleteId, hadTrial })
    .onConflictDoUpdate({
      target: entitlements.athleteId,
      set: { hadTrial: sql`${entitlements.hadTrial} or excluded.had_trial` },
    })
}

/** Replaces the Entitlement with what RevenueCat said when asked at `readAt`, unless a later answer is stored already. */
export const storeEntitlement = async (
  athlete: AthleteScope,
  { onTrial, ...read }: EntitlementRead,
  readAt: Date
): Promise<void> => {
  await noteRevenueCatCustomer(athlete, onTrial)
  await athlete.tx
    .update(entitlements)
    .set({
      ...read,
      // One that ended early is dated by the first read to find it so.
      endsAt:
        read.active || read.endsAt === null
          ? read.endsAt
          : sql`case when ${entitlements.active} then ${read.endsAt}::timestamptz else least(${entitlements.endsAt}, ${read.endsAt}::timestamptz) end`,
      readAt,
    })
    .where(
      and(
        eq(entitlements.athleteId, athlete.athleteId),
        or(isNull(entitlements.readAt), lte(entitlements.readAt, readAt))
      )
    )
}
