import { sql } from 'drizzle-orm'

import { asRealAthlete, athletesEraser } from '@/domain/contexts/athletes'
import { planningEraser } from '@/domain/contexts/planning'
import {
  type ImportSettings,
  providersEraser,
  type RequestBudget,
  revokeIntervalsBeforeErasure,
} from '@/domain/contexts/providers'
import { syncEraser } from '@/domain/contexts/sync'
import { trainingEraser } from '@/domain/contexts/training'
import type { JobsConnection } from '@/domain/db/connection'
import type { Eraser } from '@/domain/db/eraser'
import { outboxEraser } from '@/domain/outbox'

import { erase } from './erase'

export type { Erasure } from './erase'

/**
 * Every context's eraser, which a new context or table joins in the same
 * change; erasure.integration.spec.ts fails while a table holding an
 * athlete_id is missing. athletes goes last, since every other policy finds
 * the Athlete through its row.
 */
export const ERASERS: readonly Eraser[] = [
  planningEraser,
  trainingEraser,
  providersEraser,
  syncEraser,
  outboxEraser,
  athletesEraser,
]

/**
 * Erases a real Athlete's account: revokes their Intervals.icu token, then
 * deletes every row of theirs in one transaction as trainwise_erasure, which
 * may delete only that Athlete's rows. asRealAthlete never acts for a
 * Synthetic Athlete, so one is never erased this way.
 */
export const eraseAthlete = (
  connection: JobsConnection,
  athleteId: string,
  settings: ImportSettings,
  budget: RequestBudget
) =>
  erase({
    revoke: () =>
      revokeIntervalsBeforeErasure(connection, athleteId, settings, budget),
    deleteRows: async () =>
      (await asRealAthlete(connection, athleteId, async (athlete) => {
        await athlete.tx.execute(sql`set local role trainwise_erasure`)
        for (const eraser of ERASERS) await eraser.erase(athlete)
        return true
      })) === true,
  })
