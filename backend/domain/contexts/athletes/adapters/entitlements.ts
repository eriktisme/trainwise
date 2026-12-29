import { and, eq, isNull, lte, or, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import { subscriptionChanges } from '../domain/account-history'
import type { EntitlementRead } from '../domain/entitlement'
import { recordHistory } from './account-history'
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

/** Replaces the Entitlement with what RevenueCat said when asked at `readAt`, unless a later answer is stored already, and records what changed in the subscription. */
export const storeEntitlement = async (
  athlete: AthleteScope,
  { onTrial, periodStartsAt, sandbox: _notStored, ...read }: EntitlementRead,
  readAt: Date
): Promise<void> => {
  // Holds the row until this commits, so two reads at once cannot both find the same change.
  await noteRevenueCatCustomer(athlete, onTrial)
  const ofAthlete = eq(entitlements.athleteId, athlete.athleteId)
  const [before] = await athlete.tx
    .select({
      active: entitlements.active,
      storePeriodEndsAt: entitlements.storePeriodEndsAt,
      kind: entitlements.kind,
      store: entitlements.store,
      billing: entitlements.billing,
      renews: entitlements.renews,
    })
    .from(entitlements)
    .where(ofAthlete)
  const [stored] = await athlete.tx
    .update(entitlements)
    .set({
      ...read,
      endsAt: read.active ? read.endsAt : endedAt(read.endsAt, readAt),
      readAt,
    })
    .where(
      and(
        ofAthlete,
        or(isNull(entitlements.readAt), lte(entitlements.readAt, readAt))
      )
    )
    .returning({ endsAt: entitlements.endsAt })
  if (before === undefined || stored === undefined) return
  await recordHistory(
    athlete,
    subscriptionChanges(
      before,
      { ...read, periodStartsAt },
      stored.endsAt,
      readAt
    )
  )
}
