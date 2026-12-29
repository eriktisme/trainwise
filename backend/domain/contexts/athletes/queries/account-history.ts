import { and, desc, eq, inArray, sql } from 'drizzle-orm'

import type { ConsoleScope } from '@/domain/db/connection'

import { accountHistory } from '../adapters/tables'
import type { HistoryKind } from '../domain/account-history'

/** For the support console: the newest `most` things of these kinds that happened to the account, by when they did, or else by when TrainWise learned of them. */
export const accountHistoryOf = <Kind extends HistoryKind>(
  { tx, athleteId }: ConsoleScope,
  kinds: readonly Kind[],
  most: number
) => {
  const at = sql`coalesce(${accountHistory.happenedAt}, ${accountHistory.recordedAt})`
  return tx
    .select({
      kind: sql<Kind>`${accountHistory.kind}`,
      happenedAt: accountHistory.happenedAt,
      recordedAt: accountHistory.recordedAt,
      provider: accountHistory.provider,
      failure: accountHistory.failure,
      deliveryDate: accountHistory.deliveryDate,
    })
    .from(accountHistory)
    .where(
      and(
        eq(accountHistory.athleteId, athleteId),
        inArray(accountHistory.kind, [...kinds])
      )
    )
    .orderBy(desc(at), desc(accountHistory.recordedAt))
    .limit(most)
}
