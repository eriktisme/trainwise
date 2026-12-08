import { and, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { Claim, Lease } from '../app/deliver-workouts'
import type { Provider } from '../domain/connection'
import type { Delivery } from '../domain/delivery'
import { connections, deliveries } from './tables'

/** The Deliveries of the one Athlete the repository was made for. */
export const postgresAthletesDeliveries = (
  { tx, athleteId }: AthleteScope,
  provider: Provider
) => {
  const ofAthlete = and(
    eq(deliveries.athleteId, athleteId),
    eq(deliveries.provider, provider)
  )
  return {
    list: (): Promise<Delivery[]> =>
      tx
        .select({
          key: deliveries.key,
          date: deliveries.date,
          status: deliveries.status,
          failure: deliveries.failure,
          eventId: deliveries.eventId,
          content: deliveries.content,
        })
        .from(deliveries)
        .where(ofAthlete)
        .orderBy(deliveries.date, deliveries.key),
    save: async (saved: readonly Delivery[]): Promise<void> => {
      if (saved.length === 0) return
      await tx
        .insert(deliveries)
        .values(saved.map((each) => ({ ...each, athleteId, provider })))
        .onConflictDoUpdate({
          target: [deliveries.athleteId, deliveries.provider, deliveries.key],
          set: {
            date: sql`excluded.date`,
            status: sql`excluded.status`,
            failure: sql`excluded.failure`,
            eventId: sql`excluded.event_id`,
            content: sql`excluded.content`,
            updatedAt: sql`now()`,
          },
        })
    },
    forget: async (keys: readonly string[]): Promise<void> => {
      if (keys.length === 0) return
      await tx
        .delete(deliveries)
        .where(and(ofAthlete, inArray(deliveries.key, [...keys])))
    },
    forgetAll: async (): Promise<void> => {
      await tx.delete(deliveries).where(ofAthlete)
    },
  }
}

/** The lease one run of sending holds on the Athlete's Connection, as the Athlete. */
export const postgresDeliveryLease = (
  { tx, athleteId }: AthleteScope,
  provider: Provider
) => {
  const ofAthlete = and(
    eq(connections.athleteId, athleteId),
    eq(connections.provider, provider)
  )
  return {
    // By the database's clock, so every Worker agrees when a lease runs out.
    claim: async (leaseId: string, leaseMs: number): Promise<Claim> => {
      const [claimed] = await tx
        .update(connections)
        .set({
          deliveryLease: leaseId,
          deliveryLeaseUntil: sql`now() + ${leaseMs} * interval '1 millisecond'`,
        })
        .where(
          and(
            ofAthlete,
            isNull(connections.lostAt),
            or(
              isNull(connections.deliveryLeaseUntil),
              lt(connections.deliveryLeaseUntil, sql`now()`),
              eq(connections.deliveryLease, leaseId)
            )
          )
        )
        .returning({
          connectedAt: connections.connectedAt,
          scope: connections.scope,
        })
      if (claimed !== undefined) return { outcome: 'claimed', ...claimed }
      const [found] = await tx
        .select({ lostAt: connections.lostAt })
        .from(connections)
        .where(ofAthlete)
      if (found === undefined) return { outcome: 'not connected' }
      return { outcome: found.lostAt === null ? 'busy' : 'lost' }
    },
    /** Holds the Connection with FOR SHARE, so a disconnect waits; `gone` once it was deleted or replaced. */
    holds: async ({
      id,
      connectedAt,
    }: Lease): Promise<'held' | 'lost' | 'gone'> => {
      const [held] = await tx
        .select({ lease: connections.deliveryLease })
        .from(connections)
        .where(and(ofAthlete, eq(connections.connectedAt, connectedAt)))
        .for('share')
      if (held === undefined) return 'gone'
      return held.lease === id ? 'held' : 'lost'
    },
    release: async ({ id }: Lease): Promise<void> => {
      await tx
        .update(connections)
        .set({ deliveryLease: null, deliveryLeaseUntil: null })
        .where(and(ofAthlete, eq(connections.deliveryLease, id)))
    },
  }
}
