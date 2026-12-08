import { and, eq, inArray, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { Provider } from '../domain/connection'
import type { Delivery } from '../domain/delivery'
import { deliveries } from './tables'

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
