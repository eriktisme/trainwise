import { lt, sql } from 'drizzle-orm'

import type { AthleteScope, Transaction } from '@/domain/db/connection'

import type { HistoryEntry } from '../domain/account-history'
import { accountHistory } from './tables'

/** How long the history of an account is kept; the policy that lets the nightly run delete a row says the same. */
export const HISTORY_DAYS = 90

/** Adds to the Athlete's history, in the transaction of the change itself, so neither is stored without the other. */
export const recordHistory = async (
  { tx, athleteId }: AthleteScope,
  entries: readonly HistoryEntry[]
): Promise<void> => {
  if (entries.length === 0) return
  await tx
    .insert(accountHistory)
    .values(
      entries.map((entry) => ({
        athleteId,
        kind: entry.kind,
        happenedAt:
          'happenedAt' in entry && entry.happenedAt !== undefined
            ? entry.happenedAt
            : sql`now()`,
        recordedAt: 'recordedAt' in entry ? entry.recordedAt : sql`now()`,
        provider: 'provider' in entry ? entry.provider : null,
        failure: 'failure' in entry ? entry.failure : null,
        deliveryDate: 'deliveryDate' in entry ? entry.deliveryDate : null,
      }))
    )
    // A sign-in Clerk tells of twice; every other kind is recorded only as something changes.
    .onConflictDoNothing()
}

/** As trainwise_erasure, whose policy lets it delete across Athletes only a row past its time. */
export const forgetOldHistory = async (tx: Transaction): Promise<number> => {
  const deleted = await tx
    .delete(accountHistory)
    .where(
      lt(
        accountHistory.recordedAt,
        sql`now() - ${HISTORY_DAYS} * interval '1 day'`
      )
    )
  return deleted.rowCount ?? 0
}
