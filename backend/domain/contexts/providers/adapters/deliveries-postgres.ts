import { and, eq, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { Claim, Lease } from '../app/deliver-workouts'
import type { Provider } from '../domain/connection'
import type { Delivery } from '../domain/delivery'
import { connections, deliveries, deliveryLeases } from './tables'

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

/** The lease one run of sending holds for the Athlete, as the Athlete. */
export const postgresDeliveryLease = (
  { tx, athleteId }: AthleteScope,
  provider: Provider
) => {
  const ofConnection = and(
    eq(connections.athleteId, athleteId),
    eq(connections.provider, provider)
  )
  const ofLease = and(
    eq(deliveryLeases.athleteId, athleteId),
    eq(deliveryLeases.provider, provider)
  )
  return {
    // By the database's clock, so every Worker agrees when a lease runs out; it never locks the Connection.
    claim: async (leaseId: string, leaseMs: number): Promise<Claim> => {
      const [connection] = await tx
        .select({
          connectedAt: connections.connectedAt,
          scope: connections.scope,
          lostAt: connections.lostAt,
        })
        .from(connections)
        .where(ofConnection)
      if (connection === undefined) return { outcome: 'not connected' }
      if (connection.lostAt !== null) return { outcome: 'lost' }
      const until = sql`now() + ${leaseMs} * interval '1 millisecond'`
      const [claimed] = await tx
        .insert(deliveryLeases)
        .values({
          athleteId,
          provider,
          lease: leaseId,
          connectedAt: connection.connectedAt,
          until,
        })
        .onConflictDoUpdate({
          target: [deliveryLeases.athleteId, deliveryLeases.provider],
          set: { lease: leaseId, connectedAt: connection.connectedAt, until },
          setWhere: or(
            isNull(deliveryLeases.until),
            lt(deliveryLeases.until, sql`now()`),
            eq(deliveryLeases.lease, leaseId),
            ne(deliveryLeases.connectedAt, connection.connectedAt)
          ),
        })
        .returning({ lease: deliveryLeases.lease })
      if (claimed === undefined) return { outcome: 'busy' }
      return {
        outcome: 'claimed',
        connectedAt: connection.connectedAt,
        scope: connection.scope,
      }
    },
    /** Holds the Connection with FOR SHARE, so a disconnect waits; `gone` once it was deleted or replaced. */
    holds: async ({
      id,
      connectedAt,
    }: Lease): Promise<'held' | 'lost' | 'gone'> => {
      const [held] = await tx
        .select({ athleteId: connections.athleteId })
        .from(connections)
        .where(and(ofConnection, eq(connections.connectedAt, connectedAt)))
        .for('share')
      if (held === undefined) return 'gone'
      const [lease] = await tx
        .select({ lease: deliveryLeases.lease })
        .from(deliveryLeases)
        .where(ofLease)
      return lease?.lease === id ? 'held' : 'lost'
    },
    forget: async (): Promise<void> => {
      await tx.delete(deliveryLeases).where(ofLease)
    },
    // Kept as a row, freed, so the Athlete's erasure always has one to delete.
    release: async ({ id }: Lease): Promise<void> => {
      await tx
        .update(deliveryLeases)
        .set({ lease: null, until: null })
        .where(and(ofLease, eq(deliveryLeases.lease, id)))
    },
  }
}
