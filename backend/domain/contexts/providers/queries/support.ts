import { and, asc, eq } from 'drizzle-orm'

import type { ConsoleScope } from '@/domain/db/connection'

import { connections, deliveries, imports } from '../adapters/tables'
import { LEASE_MS } from '../app/deliver-workouts'
import { INTERVALS, type Provider } from '../domain/connection'
import type { DeliveryFailure, DeliveryStatus } from '../domain/delivery'
import type { ImportStatus } from '../domain/import'

/*
 * What the support console asks, reading only the columns its role is
 * granted: never a token, the account a Connection is to, or what was sent.
 */

/** Each of the Athlete's Connections, lost ones included. */
export const connectionStatesOf = ({
  tx,
  athleteId,
}: ConsoleScope): Promise<
  {
    readonly provider: Provider
    readonly connectedAt: Date
    readonly lostAt: Date | null
  }[]
> =>
  tx
    .select({
      provider: connections.provider,
      connectedAt: connections.connectedAt,
      lostAt: connections.lostAt,
    })
    .from(connections)
    .where(eq(connections.athleteId, athleteId))
    .orderBy(asc(connections.provider))

/** How the Import from Intervals.icu stands, or undefined when none ever ran, as for an Athlete who connected before agreeing to it. */
export const intervalsImportStatusOf = async ({
  tx,
  athleteId,
}: ConsoleScope): Promise<ImportStatus | undefined> => {
  const [found] = await tx
    .select({ status: imports.status })
    .from(imports)
    .where(
      and(eq(imports.athleteId, athleteId), eq(imports.provider, INTERVALS))
    )
  return found?.status
}

/** Where one Delivery to Intervals.icu stands; `stopped` when the run sending it must have ended, since it held no lease this long. */
export interface DeliveryStanding {
  readonly date: string
  readonly status: DeliveryStatus | 'stopped'
  readonly failure: DeliveryFailure | null
  readonly at: Date
}

/** The Athlete's Deliveries to Intervals.icu, soonest first; the next run forgets those of past days. */
export const intervalsDeliveriesOf = async (
  { tx, athleteId }: ConsoleScope,
  now: Date
): Promise<DeliveryStanding[]> => {
  const rows = await tx
    .select({
      date: deliveries.date,
      status: deliveries.status,
      failure: deliveries.failure,
      at: deliveries.updatedAt,
    })
    .from(deliveries)
    .where(
      and(
        eq(deliveries.athleteId, athleteId),
        eq(deliveries.provider, INTERVALS)
      )
    )
    .orderBy(asc(deliveries.date))
  return rows.map((row) => ({
    ...row,
    status:
      row.status === 'sending' && now.getTime() - row.at.getTime() > LEASE_MS
        ? 'stopped'
        : row.status,
  }))
}
