import { eq, lte, sql } from 'drizzle-orm'

import type { JobsConnection, Transaction } from '@/domain/db/connection'

import type { RevokeAlone } from '../app/revoke'
import type { Revocation } from '../app/revoke-later'
import { INTERVALS } from '../domain/connection'
import { athletesHoldingAccounts } from '../queries/connected'
import { revocations } from './tables'

/** How long a token waits for Intervals.icu to answer: as long as the GDPR gives to act on a request to erase. */
export const KEEP_REVOCATION_DAYS = 30

const CONNECTING = sql`hashtextextended('connecting intervals.icu', 0)`

/** Held from before the token is asked for until the Connection commits, so no revocation lands in between; whose account it is is known only after. */
export const holdConnecting = async (tx: Transaction): Promise<void> => {
  await tx.execute(sql`select pg_advisory_xact_lock_shared(${CONNECTING})`)
}

/** In the erasing transaction, as trainwise_erasure, which may add one and never read it. */
export const keepRevocation = async (
  tx: Transaction,
  { id, sealed }: Revocation
): Promise<void> => {
  await tx.execute(
    sql`insert into ${revocations} (id, sealed) values (${id}, ${sealed})`
  )
}

/** Revokes in a transaction that nobody connects during, open while Intervals.icu answers, as the Import's are; it holds no Athlete's row. */
export const revokeAlone =
  (
    connection: JobsConnection,
    /** Still connected themselves while they are being erased. */
    erasingAthleteId?: string
  ): RevokeAlone =>
  (account, revoke) =>
    connection.acrossAthletes(async (tx) => {
      const { rows } = await tx.execute<{ alone: boolean }>(
        sql`select pg_try_advisory_xact_lock(${CONNECTING}) as alone`
      )
      if (rows[0]?.alone !== true) return 'connecting'
      const holders = await athletesHoldingAccounts(tx, INTERVALS, [account])
      return holders.get(account)?.some((id) => id !== erasingAthleteId)
        ? 'held'
        : revoke()
    })

export const postgresRevocations = (connection: JobsConnection) => {
  const asRevoker = <T>(work: (tx: Transaction) => Promise<T>) =>
    connection.acrossAthletes(async (tx) => {
      await tx.execute(sql`set local role trainwise_revoker`)
      return work(tx)
    })
  return {
    /** Deletes every one kept for KEEP_REVOCATION_DAYS, and answers how many. */
    giveUp: (): Promise<number> =>
      asRevoker(async (tx) => {
        const deleted = await tx
          .delete(revocations)
          .where(
            lte(
              revocations.keptOn,
              sql`current_date - ${KEEP_REVOCATION_DAYS}::int`
            )
          )
        return deleted.rowCount ?? 0
      }),
    /** Counts this run on each, and answers them in any order, so one Intervals.icu keeps failing never holds the others back. */
    startPass: () =>
      asRevoker(async (tx) => {
        await tx
          .update(revocations)
          .set({ passes: sql`${revocations.passes} + 1` })
        return tx
          .select({
            id: revocations.id,
            sealed: revocations.sealed,
            passes: revocations.passes,
          })
          .from(revocations)
          .orderBy(sql`random()`)
      }),
    forget: (id: string): Promise<void> =>
      asRevoker(async (tx) => {
        await tx.delete(revocations).where(eq(revocations.id, id))
      }),
  }
}
