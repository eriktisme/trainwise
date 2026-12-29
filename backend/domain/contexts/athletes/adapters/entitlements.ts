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

/** Keeps that RevenueCat may know the Athlete, so the nightly run reads them until they have access, and that they had a trial, when it says so. */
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

/*
 * When access ended, once RevenueCat says it has. RevenueCat then gives only
 * the last period's end, which leaves out a grace period and, for a refund,
 * is still to come, so the end access was stored with counts too, up to the
 * read that found it over. Later reads keep the first answer.
 */
const endedAt = (periodEndedAt: Date | null, readAt: Date) => {
  const period = sql`${periodEndedAt}::timestamptz`
  const read = sql`${readAt}::timestamptz`
  const { active, endsAt } = entitlements
  return sql`case
    when not ${active} then coalesce(${endsAt}, ${period})
    when ${endsAt} is null then coalesce(${period}, ${read})
    else greatest(least(${endsAt}, ${read}), ${period})
  end`
}

/** Replaces the Entitlement with what RevenueCat said when asked at `readAt`, unless a later answer is stored already. */
export const storeEntitlement = async (
  athlete: AthleteScope,
  { onTrial, sandbox: _notStored, ...read }: EntitlementRead,
  readAt: Date
): Promise<void> => {
  await noteRevenueCatCustomer(athlete, onTrial)
  await athlete.tx
    .update(entitlements)
    .set({
      ...read,
      endsAt: read.active ? read.endsAt : endedAt(read.endsAt, readAt),
      readAt,
    })
    .where(
      and(
        eq(entitlements.athleteId, athlete.athleteId),
        or(isNull(entitlements.readAt), lte(entitlements.readAt, readAt))
      )
    )
}
