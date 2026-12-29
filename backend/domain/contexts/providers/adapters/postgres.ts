import { and, eq, isNull, lt, or } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { HevyTokens } from '../app/ask-hevy'
import type { AthletesConnections } from '../app/ports'
import type { Provider } from '../domain/connection'
import { connections } from './tables'

export const postgresAthletesConnections = ({
  tx,
  athleteId,
}: AthleteScope): Omit<AthletesConnections, 'markLost'> & {
  /** Answers whether this marked it, and not an earlier call. */
  readonly markLost: (
    ...args: Parameters<AthletesConnections['markLost']>
  ) => Promise<boolean>
} => {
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
          sealedRefreshToken: connections.sealedRefreshToken,
          expiresAt: connections.expiresAt,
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
        .values({
          ...connection,
          sealedRefreshToken: connection.sealedRefreshToken ?? null,
          expiresAt: connection.expiresAt ?? null,
          athleteId,
        })
        .onConflictDoUpdate({
          target: [connections.athleteId, connections.provider],
          set: {
            providerAthleteId: connection.providerAthleteId,
            scope: connection.scope,
            sealedAccessToken: connection.sealedAccessToken,
            sealedRefreshToken: connection.sealedRefreshToken ?? null,
            expiresAt: connection.expiresAt ?? null,
            refreshingUntil: null,
            connectedAt: connection.connectedAt,
            lostAt: connection.lostAt,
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
          sealedRefreshToken: connections.sealedRefreshToken,
          expiresAt: connections.expiresAt,
          connectedAt: connections.connectedAt,
          lostAt: connections.lostAt,
        })
      return taken
    },
    markLost: async (provider, connectedAt, at) => {
      const marked = await tx
        .update(connections)
        .set({ lostAt: at })
        .where(
          and(
            ofAthlete(provider),
            eq(connections.connectedAt, connectedAt),
            isNull(connections.lostAt)
          )
        )
        .returning({ provider: connections.provider })
      return marked.length > 0
    },
  }
}

/*
 * Hevy's refresh tokens work once, so only the job that claims the
 * Connection refreshes it, and saves the new pair before letting go. A claim
 * that outlives a crashed job runs out by itself.
 */
export const postgresHevyTokens = ({
  tx,
  athleteId,
}: AthleteScope): HevyTokens => {
  const theConnection = (connectedAt: Date) =>
    and(
      eq(connections.athleteId, athleteId),
      eq(connections.provider, 'hevy'),
      eq(connections.connectedAt, connectedAt),
      isNull(connections.lostAt)
    )
  return {
    claimRefresh: async (connectedAt, now, until) =>
      (
        await tx
          .update(connections)
          .set({ refreshingUntil: until })
          .where(
            and(
              theConnection(connectedAt),
              or(
                isNull(connections.refreshingUntil),
                lt(connections.refreshingUntil, now)
              )
            )
          )
          .returning({ sealed: connections.sealedRefreshToken })
      ).length === 1,
    saveRefreshed: async (connectedAt, tokens) => {
      await tx
        .update(connections)
        .set({ ...tokens, refreshingUntil: null })
        .where(theConnection(connectedAt))
    },
    releaseRefresh: async (connectedAt) => {
      await tx
        .update(connections)
        .set({ refreshingUntil: null })
        .where(theConnection(connectedAt))
    },
  }
}
