import { and, eq, inArray, isNull } from 'drizzle-orm'

import type { Transaction } from '@/domain/db/connection'

import { HEVY, INTERVALS, type Provider } from '../domain/connection'
import { connections } from '../adapters/tables'

const athletesConnectedTo = async (
  tx: Transaction,
  provider: Provider
): Promise<string[]> =>
  (
    await tx
      .select({ athleteId: connections.athleteId })
      .from(connections)
      .where(
        and(eq(connections.provider, provider), isNull(connections.lostAt))
      )
  ).map((row) => row.athleteId)

/** Every real Athlete connected to Intervals.icu whose Connection still works; run as trainwise_jobs, which reads no token. */
export const athletesConnectedToIntervals = (tx: Transaction) =>
  athletesConnectedTo(tx, INTERVALS)

/** Every real Athlete connected to Hevy whose Connection still works; run as trainwise_jobs, which reads no token. */
export const athletesConnectedToHevy = (tx: Transaction) =>
  athletesConnectedTo(tx, HEVY)

/** Every real Athlete connected to each of these accounts at the Provider, lost or not, by account; run as trainwise_jobs, which reads no token. */
export const athletesHoldingAccounts = async (
  tx: Transaction,
  provider: Provider,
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
        eq(connections.provider, provider),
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
