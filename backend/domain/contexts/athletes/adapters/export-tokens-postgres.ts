import { and, eq, gt } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import { exportTokens } from './tables'

export interface StoredExportToken {
  readonly createdAt: Date
  readonly expiresAt: Date
  readonly lastUsedAt: Date | null
}

const stored = {
  createdAt: exportTokens.createdAt,
  expiresAt: exportTokens.expiresAt,
  lastUsedAt: exportTokens.lastUsedAt,
}

/** The Athlete's Export Token, through the one row each Athlete may have. */
export const postgresAthletesExportToken = ({
  tx,
  athleteId,
}: AthleteScope) => {
  const mine = eq(exportTokens.athleteId, athleteId)
  return {
    current: async (): Promise<StoredExportToken | undefined> => {
      const [row] = await tx.select(stored).from(exportTokens).where(mine)
      return row
    },
    // Deleted first, so a new token always replaces the last, which then opens nothing.
    replace: async (
      tokenHash: string,
      token: StoredExportToken
    ): Promise<void> => {
      await tx.delete(exportTokens).where(mine)
      await tx.insert(exportTokens).values({ athleteId, tokenHash, ...token })
    },
    renew: async (expiresAt: Date): Promise<StoredExportToken | undefined> => {
      const [row] = await tx
        .update(exportTokens)
        .set({ expiresAt })
        .where(mine)
        .returning(stored)
      return row
    },
    // Only the token that opened the Export, so one replaced meanwhile is never marked.
    used: async (tokenHash: string, now: Date): Promise<void> => {
      await tx
        .update(exportTokens)
        .set({ lastUsedAt: now })
        .where(and(mine, eq(exportTokens.tokenHash, tokenHash)))
    },
    remove: async (): Promise<void> => {
      await tx.delete(exportTokens).where(mine)
    },
    holds: async (tokenHash: string, now: Date): Promise<boolean> => {
      const [row] = await tx
        .select({ athleteId: exportTokens.athleteId })
        .from(exportTokens)
        .where(
          and(
            mine,
            eq(exportTokens.tokenHash, tokenHash),
            gt(exportTokens.expiresAt, now)
          )
        )
      return row !== undefined
    },
  }
}
