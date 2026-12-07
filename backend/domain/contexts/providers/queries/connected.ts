import { eq } from 'drizzle-orm'

import type { Transaction } from '@/domain/db/connection'

import { INTERVALS } from '../domain/connection'
import { connections } from '../adapters/tables'

/** Every real Athlete connected to Intervals.icu; run as trainwise_jobs, which reads no token. */
export const athletesConnectedToIntervals = async (
  tx: Transaction
): Promise<string[]> =>
  (
    await tx
      .select({ athleteId: connections.athleteId })
      .from(connections)
      .where(eq(connections.provider, INTERVALS))
  ).map((row) => row.athleteId)
