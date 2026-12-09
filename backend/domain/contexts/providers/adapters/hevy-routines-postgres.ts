import { asc, eq, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { HevySlot } from '../domain/hevy'
import { hevyRoutines } from './tables'

/** The routines TrainWise keeps in the Hevy folder of the one Athlete the repository was made for. */
export const postgresHevyRoutines = ({ tx, athleteId }: AthleteScope) => ({
  list: (): Promise<HevySlot[]> =>
    tx
      .select({
        slot: hevyRoutines.slot,
        routineId: hevyRoutines.routineId,
        folderId: hevyRoutines.folderId,
        content: hevyRoutines.content,
      })
      .from(hevyRoutines)
      .where(eq(hevyRoutines.athleteId, athleteId))
      .orderBy(asc(hevyRoutines.slot)),
  save: async (slot: HevySlot): Promise<void> => {
    await tx
      .insert(hevyRoutines)
      .values({ ...slot, athleteId })
      .onConflictDoUpdate({
        target: [hevyRoutines.athleteId, hevyRoutines.slot],
        set: {
          routineId: slot.routineId,
          folderId: slot.folderId,
          content: slot.content,
          updatedAt: sql`now()`,
        },
      })
  },
  forgetAll: async (): Promise<void> => {
    await tx.delete(hevyRoutines).where(eq(hevyRoutines.athleteId, athleteId))
  },
})
