import {
  asRealAthlete,
  mirrorThresholds,
  sameThresholds,
  thresholdsOf,
} from '@/domain/contexts/athletes'
import {
  athletesConnectedToIntervals,
  type ImportSettings,
  type RequestBudget,
  syncIntervalsThresholds,
} from '@/domain/contexts/providers'
import type { JobsConnection } from '@/domain/db/connection'
import { handleOnce, type QueuedMessage, recordMessage } from '@/domain/outbox'

import { askEveryoneFor } from './asks'
import type { Delivered } from './handled'
import { RetryLater } from './retry'

/*
 * Copies the Athlete's Thresholds, acting for them only through
 * asRealAthlete, then marks the message handled. A change announces itself,
 * so the Season Plan is drafted again and the Forecasts worked out again.
 * Copying twice writes the same rows, so a second delivery that gets this
 * far does no harm.
 */
export const deliverSyncThresholds = async (
  connection: JobsConnection,
  settings: ImportSettings,
  budget: RequestBudget,
  message: QueuedMessage
): Promise<Delivered> => {
  const { athleteId } = message
  const syncing = await syncIntervalsThresholds(
    connection,
    athleteId,
    settings,
    budget,
    async (thresholds) => {
      await asRealAthlete(connection, athleteId, async (athlete) => {
        // Before mirroring, which leaves the transaction as trainwise_mirror, which cannot add a message.
        if (!sameThresholds(await thresholdsOf(athlete), thresholds)) {
          await recordMessage(athlete, {
            type: 'season plan inputs changed',
            payload: {},
          })
          await recordMessage(athlete, {
            type: 'update forecasts',
            payload: {},
          })
        }
        await mirrorThresholds(athlete, thresholds, new Date())
      })
    }
  )
  if (syncing.outcome === 'unavailable')
    throw new RetryLater('IntervalsUnavailable', syncing.retryAfterSeconds)
  return {
    delivered: await handleOnce(connection, message, async () => {}),
    outcome: syncing.outcome,
  }
}

/*
 * Keeps every connected Athlete's Thresholds current, one message each, so
 * one Athlete's failure is retried on its own. Each message's ID is made
 * from the Athlete and the day, so a retried step records nothing new. Each
 * is recorded as its Athlete through asRealAthlete, the one way a job acts
 * for one.
 */
export const askForThresholds = async (
  connection: JobsConnection,
  day: string
): Promise<number> => {
  const connected = await connection.acrossAthletes(
    athletesConnectedToIntervals
  )
  return askEveryoneFor(connection, connected, 'sync thresholds', day)
}
