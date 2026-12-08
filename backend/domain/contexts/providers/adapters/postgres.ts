import { and, eq, isNull } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { AthletesConnections } from '../app/ports'
import type { Provider } from '../domain/connection'
import { connections } from './tables'

export const postgresAthletesConnections = ({
  tx,
  athleteId,
}: AthleteScope): AthletesConnections => {
  const ofAthlete = (provider: Provider) =>
    and(
      eq(connections.athleteId, athleteId),
      eq(connections.provider, provider)
    )
  return {
    find: async (provider) => {
      const [found] = await tx
        .select({
          provider: connections.provider,
          providerAthleteId: connections.providerAthleteId,
          scope: connections.scope,
          sealedAccessToken: connections.sealedAccessToken,
          connectedAt: connections.connectedAt,
          lostAt: connections.lostAt,
        })
        .from(connections)
        .where(ofAthlete(provider))
      return found
    },
    save: async (connection) => {
      await tx
        .insert(connections)
        .values({ ...connection, athleteId })
        .onConflictDoUpdate({
          target: [connections.athleteId, connections.provider],
          set: {
            providerAthleteId: connection.providerAthleteId,
            scope: connection.scope,
            sealedAccessToken: connection.sealedAccessToken,
            connectedAt: connection.connectedAt,
            lostAt: connection.lostAt,
            // A new Connection, so a run sending for the old one holds nothing.
            deliveryLease: null,
            deliveryLeaseUntil: null,
          },
        })
    },
    take: async (provider) => {
      const [taken] = await tx
        .delete(connections)
        .where(ofAthlete(provider))
        .returning({
          provider: connections.provider,
          providerAthleteId: connections.providerAthleteId,
          scope: connections.scope,
          sealedAccessToken: connections.sealedAccessToken,
          connectedAt: connections.connectedAt,
          lostAt: connections.lostAt,
        })
      return taken
    },
    markLost: async (provider, connectedAt, at) => {
      await tx
        .update(connections)
        .set({ lostAt: at })
        .where(
          and(
            ofAthlete(provider),
            eq(connections.connectedAt, connectedAt),
            isNull(connections.lostAt)
          )
        )
    },
  }
}
