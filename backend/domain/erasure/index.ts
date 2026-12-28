import { sql } from 'drizzle-orm'

import {
  asRealAthlete,
  athletesEraser,
  deleteRevenueCatCustomer,
  forgetErased,
  rememberErased,
  type RevenueCatSettings,
} from '@/domain/contexts/athletes'
import {
  type AsAthlete,
  ClaudeRefused,
  type ClaudeSettings,
  coachingEraser,
  deleteCoachBatches,
  sendsBatches,
} from '@/domain/contexts/coaching'
import { planningEraser } from '@/domain/contexts/planning'
import {
  clearHevyBeforeErasure,
  type ImportSettings,
  keepRevocation,
  providersEraser,
  type RequestBudget,
  revocationOf,
  revokeIntervalsBeforeErasure,
} from '@/domain/contexts/providers'
import { syncEraser } from '@/domain/contexts/sync'
import { trainingEraser } from '@/domain/contexts/training'
import { wellnessEraser } from '@/domain/contexts/wellness'
import { eraseFromAudit } from '@/domain/console'
import type { JobsConnection } from '@/domain/db/connection'
import type { Eraser } from '@/domain/db/eraser'
import { outboxEraser } from '@/domain/outbox'
import {
  deletePostHogPerson,
  type PostHogSettings,
} from '@/domain/platform/posthog'

import { erase } from './erase'

export type { Erasure } from './erase'
export { ClaudeRefused } from '@/domain/contexts/coaching'

class NoAthlete extends Error {
  override name = 'NoAthlete'
}

/**
 * Every context's eraser, which a new context or table joins in the same
 * change; erasure.integration.spec.ts fails while a table in the app's
 * schemas is neither named here nor kept for a reason. providers goes first,
 * so a History Import page holding the Connection finishes before the
 * Activities it stores are deleted, and athletes last, since every other
 * policy finds the Athlete through its row.
 */
export const ERASERS: readonly Eraser[] = [
  providersEraser,
  coachingEraser,
  planningEraser,
  trainingEraser,
  wellnessEraser,
  syncEraser,
  outboxEraser,
  athletesEraser,
]

/**
 * Erases a real Athlete's account: revokes their Intervals.icu token, or
 * keeps it sealed to revoke later when Intervals.icu does not answer, and
 * empties their TrainWise routines in Hevy, deletes their PostHog person
 * and the product events the app sent, the Message Batches the Coach sent
 * to Anthropic, and their customer at RevenueCat, then deletes every row of
 * theirs in one transaction as trainwise_erasure, which may delete only that
 * Athlete's rows, moves the console's audit lines about
 * them to a random ID, and remembers the User was erased, so
 * signIn makes them no new Athlete. The transaction holds the User's lock
 * alone, so it waits for every transaction of theirs already running.
 * asRealAthlete never acts for a Synthetic Athlete, or for an Athlete that is
 * not this User's, so neither is erased this way.
 */
export const eraseAthlete = (
  connection: JobsConnection,
  {
    athleteId,
    userId,
  }: { readonly athleteId: string; readonly userId: string },
  settings: ImportSettings,
  budget: RequestBudget,
  posthog: PostHogSettings,
  claude: ClaudeSettings,
  revenueCat: RevenueCatSettings
) =>
  erase({
    revoke: async () => {
      const revoked = await revokeIntervalsBeforeErasure(
        connection,
        athleteId,
        settings,
        budget
      )
      // Best effort: Hevy's token cannot be revoked through its API, so an emptied routine is all there is to leave behind.
      await clearHevyBeforeErasure(connection, athleteId, settings).catch(
        () => undefined
      )
      return revoked
    },
    forgetPerson: () => deletePostHogPerson(posthog, userId),
    deleteBatches: async () => {
      const asAthlete: AsAthlete = async (work) => {
        const done = await asRealAthlete(
          connection,
          athleteId,
          async (athlete) => ({
            value: await work(athlete),
          })
        )
        if (done === undefined) throw new NoAthlete()
        return done.value
      }
      try {
        const deleted = await deleteCoachBatches(asAthlete, claude)
        return deleted instanceof ClaudeRefused
          ? { refused: deleted.status }
          : deleted
      } catch (error) {
        // An Athlete that is not there has no batches to delete; deleting the rows then finds none either.
        if (error instanceof NoAthlete) return true
        throw error
      }
    },
    deleteCustomer: () => deleteRevenueCatCustomer(revenueCat, athleteId),
    deleteRows: async ({ revokeLater }) =>
      (await asRealAthlete(
        connection,
        athleteId,
        async (athlete) => {
          const revocation = revokeLater
            ? await revocationOf(athlete, settings)
            : undefined
          await athlete.tx.execute(sql`set local role trainwise_erasure`)
          // A Workflow may have recorded a send since deleteBatches; holding the User's lock alone, none can record one now, or after the Athlete is gone.
          if (await sendsBatches(athlete)) return 'batches left' as const
          if (revocation !== undefined)
            await keepRevocation(athlete.tx, revocation)
          await eraseFromAudit(athlete)
          for (const eraser of ERASERS) await eraser.erase(athlete)
          await rememberErased(athlete)
          return 'erased' as const
        },
        userId
      )) ?? 'not found',
  })

/** Forgets the Users erased more than a day ago, whose sessions ran out long before. */
export const forgetErasedUsers = (
  connection: JobsConnection
): Promise<number> =>
  connection.acrossAthletes(async (tx) => {
    await tx.execute(sql`set local role trainwise_erasure`)
    return forgetErased(tx)
  })
