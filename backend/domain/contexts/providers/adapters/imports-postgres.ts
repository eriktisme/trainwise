import { and, eq, lt, sql } from 'drizzle-orm'

import type { AthleteScope, Transaction } from '@/domain/db/connection'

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
          pages: imports.pages,
          advancedAt: imports.advancedAt,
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
        pages: 0,
        advancedAt: connectedAt,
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
    advance: async ({ page, by, finishedAt }) => {
      await tx
        .update(imports)
        .set({
          activities: sql`${imports.activities} + ${by}`,
          pages: page,
          advancedAt: sql`now()`,
          ...(finishedAt === null ? {} : { status: 'done', finishedAt }),
        })
        .where(and(ofAthlete, eq(imports.pages, page - 1)))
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
      lostAt: connections.lostAt,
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

/** Every real Athlete's Import still running that has not counted a page in since `before`, read as trainwise_jobs. */
export const stalledImports = (
  tx: Transaction,
  before: Date
): Promise<{ athleteId: string }[]> =>
  tx
    .select({ athleteId: imports.athleteId })
    .from(imports)
    .where(and(eq(imports.status, 'running'), lt(imports.advancedAt, before)))

/** Calls the Athlete's Import failed if it is still running and still has not moved since `before`. */
export const failIfStalled = async (
  { tx, athleteId }: AthleteScope,
  provider: Provider,
  before: Date,
  at: Date
): Promise<boolean> => {
  const failed = await tx
    .update(imports)
    .set({ status: 'failed', finishedAt: at })
    .where(
      and(
        eq(imports.athleteId, athleteId),
        eq(imports.provider, provider),
        eq(imports.status, 'running'),
        lt(imports.advancedAt, before)
      )
    )
    .returning({ athleteId: imports.athleteId })
  return failed.length > 0
}
