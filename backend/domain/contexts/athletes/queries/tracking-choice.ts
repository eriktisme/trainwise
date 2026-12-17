import { and, eq, isNotNull } from 'drizzle-orm'

import type { Transaction } from '@/domain/db/connection'

import { athleteProfiles, athletes } from '../adapters/tables'

/**
 * The one check before the server sends PostHog anything about an Athlete:
 * the Clerk user ID the app's events are tied to, to send it under, or
 * undefined when nothing may be sent. Only the Athlete's own Allow allows
 * it; no answer counts as no, and a Synthetic Athlete never allows it.
 * Run as trainwise_jobs.
 */
export const trackedUserOf = async (
  tx: Transaction,
  athleteId: string
): Promise<string | undefined> => {
  const [tracked] = await tx
    .select({ userId: athletes.userId })
    .from(athletes)
    .innerJoin(athleteProfiles, eq(athleteProfiles.athleteId, athletes.id))
    .where(
      and(
        eq(athletes.id, athleteId),
        // Filtered even though row-level security leaves them out too, so either alone holds.
        eq(athletes.synthetic, false),
        eq(athleteProfiles.trackingChoice, 'granted'),
        // The iPhone's setting an older build sent is not an answer.
        isNotNull(athleteProfiles.trackingAnsweredAt)
      )
    )
  return tracked?.userId
}
