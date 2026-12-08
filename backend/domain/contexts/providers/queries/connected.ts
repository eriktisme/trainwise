import { and, eq, inArray, isNull } from 'drizzle-orm'

import type { Transaction } from '@/domain/db/connection'

import { INTERVALS } from '../domain/connection'
import { connections } from '../adapters/tables'

/** Every real Athlete connected to Intervals.icu whose Connection still works; run as trainwise_jobs, which reads no token. */
export const athletesConnectedToIntervals = async (
  tx: Transaction
): Promise<string[]> =>
  (
    await tx
      .select({ athleteId: connections.athleteId })
      .from(connections)
      .where(
        and(eq(connections.provider, INTERVALS), isNull(connections.lostAt))
      )
  ).map((row) => row.athleteId)

/** Every real Athlete connected to each of these Intervals.icu accounts, lost or not, by account; run as trainwise_jobs, which reads no token. */
export const athletesHoldingIntervalsAccounts = async (
  tx: Transaction,
  providerAthleteIds: readonly string[]
): Promise<Map<string, string[]>> => {
  const holders = new Map<string, string[]>()
  if (providerAthleteIds.length === 0) return holders
  const rows = await tx
    .select({
      athleteId: connections.athleteId,
      providerAthleteId: connections.providerAthleteId,
    })
    .from(connections)
    .where(
      and(
        eq(connections.provider, INTERVALS),
        inArray(connections.providerAthleteId, [...new Set(providerAthleteIds)])
      )
    )
  for (const row of rows)
    holders.set(row.providerAthleteId, [
      ...(holders.get(row.providerAthleteId) ?? []),
      row.athleteId,
    ])
  return holders
}
