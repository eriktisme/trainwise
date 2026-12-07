import { and, eq, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { AthletesImports } from '../app/import'
import type { Provider, StoredConnection } from '../domain/connection'
import type { Import } from '../domain/import'
import { connections, imports } from './tables'

export const postgresAthletesImports = (
  { tx, athleteId }: AthleteScope,
  provider: Provider
): AthletesImports => {
  const ofAthlete = and(
    eq(imports.athleteId, athleteId),
    eq(imports.provider, provider)
  )
  return {
    find: async (): Promise<Import | undefined> => {
      const [found] = await tx
        .select({
          provider: imports.provider,
          connectedAt: imports.connectedAt,
          status: imports.status,
          activities: imports.activities,
          finishedAt: imports.finishedAt,
        })
        .from(imports)
        .where(ofAthlete)
      return found
    },
    start: async (connectedAt) => {
      const fresh = {
        connectedAt,
        status: 'running' as const,
        activities: 0,
        finishedAt: null,
      }
      await tx
        .insert(imports)
        .values({ athleteId, provider, ...fresh })
        .onConflictDoUpdate({
          target: [imports.athleteId, imports.provider],
          set: fresh,
        })
    },
    advance: async (by, finishedAt) => {
      await tx
        .update(imports)
        .set({
          activities: sql`${imports.activities} + ${by}`,
          ...(finishedAt === null ? {} : { status: 'done', finishedAt }),
        })
        .where(ofAthlete)
    },
    fail: async (at) => {
      await tx
        .update(imports)
        .set({ status: 'failed', finishedAt: at })
        .where(ofAthlete)
    },
  }
}

/** Held with FOR SHARE, so a disconnect or a reconnect waits until the transaction ends. */
export const holdConnection = async (
  { tx, athleteId }: AthleteScope,
  provider: Provider
): Promise<StoredConnection | undefined> => {
  const [held] = await tx
    .select({
      provider: connections.provider,
      providerAthleteId: connections.providerAthleteId,
      scope: connections.scope,
      sealedAccessToken: connections.sealedAccessToken,
      connectedAt: connections.connectedAt,
    })
    .from(connections)
    .where(
      and(
        eq(connections.athleteId, athleteId),
        eq(connections.provider, provider)
      )
    )
    .for('share')
  return held
}

/** Deletes the Athlete's Import, which a disconnect does with the Connection. */
export const forgetImport = async (
  { tx, athleteId }: AthleteScope,
  provider: Provider
): Promise<void> => {
  await tx
    .delete(imports)
    .where(
      and(eq(imports.athleteId, athleteId), eq(imports.provider, provider))
    )
}
