import { asRealAthlete } from '@/domain/contexts/athletes'
import {
  athletesConnectedToIntervals,
  catchUpIntervalsActivities,
  type ImportSettings,
  checkIntervalsAccess,
  type CheckingAccess,
  type RequestBudget,
  syncIntervalsActivity,
  type SyncingActivities,
} from '@/domain/contexts/providers'
import type { JobsConnection } from '@/domain/db/connection'
import {
  handleOnce,
  hasLaterAbout,
  messageIdFor,
  type QueuedMessage,
  recordMessage,
} from '@/domain/outbox'

import { RetryLater } from './retry'

type Delivered = {
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome: string
}

// Storing the same Activity twice changes nothing, so a second delivery that gets this far does no harm.
const handledAfter = async (
  connection: JobsConnection,
  message: QueuedMessage,
  syncing: SyncingActivities | CheckingAccess
): Promise<Delivered> => {
  if (syncing.outcome === 'unavailable')
    throw new RetryLater('IntervalsUnavailable', syncing.retryAfterSeconds)
  return {
    delivered: await handleOnce(connection, message, async () => {}),
    outcome: syncing.outcome,
  }
}

/** Brings the one Activity a webhook named up to date, acting for the Athlete only through asRealAthlete. */
export const deliverSyncActivity = async (
  connection: JobsConnection,
  settings: ImportSettings,
  budget: RequestBudget,
  message: QueuedMessage
): Promise<Delivered> => {
  const { activityId } = message.payload
  if (typeof activityId !== 'string')
    throw new Error('A sync activity message names no Activity.')
  // A burst of webhooks about one Activity costs one request: the last recorded fetches after all of them.
  if (await hasLaterAbout(connection, message, 'activityId'))
    return {
      delivered: await handleOnce(connection, message, async () => {}),
      outcome: 'covered by a later message',
    }
  return handledAfter(
    connection,
    message,
    await syncIntervalsActivity(
      connection,
      message.athleteId,
      activityId,
      settings,
      budget
    )
  )
}

/** The nightly pass for one Athlete, which fetches whatever a webhook missed. */
export const deliverCatchUp = async (
  connection: JobsConnection,
  settings: ImportSettings,
  budget: RequestBudget,
  message: QueuedMessage
): Promise<Delivered> =>
  handledAfter(
    connection,
    message,
    await catchUpIntervalsActivities(
      connection,
      message.athleteId,
      settings,
      budget
    )
  )

/** Intervals.icu said the Athlete changed what TrainWise may read, so it reads their account once to see whether it still may. */
export const deliverCheckAccess = async (
  connection: JobsConnection,
  settings: ImportSettings,
  budget: RequestBudget,
  message: QueuedMessage
): Promise<Delivered> =>
  handledAfter(
    connection,
    message,
    await checkIntervalsAccess(connection, message.athleteId, settings, budget)
  )

/*
 * Asks for the nightly pass for every real Athlete whose Connection still
 * works, one message each, with an ID made from the Athlete and the day, so
 * a retried step records nothing new.
 */
export const askForCatchUps = async (
  connection: JobsConnection,
  day: string
): Promise<number> => {
  const connected = await connection.acrossAthletes(
    athletesConnectedToIntervals
  )
  let asked = 0
  for (const athleteId of connected) {
    const recorded = await asRealAthlete(connection, athleteId, (athlete) =>
      recordMessage(
        { ...athlete, relayAfterCommit: () => {} },
        {
          type: 'catch up activities',
          payload: {},
          id: messageIdFor(`catch-up-activities:${athleteId}:${day}`),
        }
      ).then(() => true)
    )
    if (recorded === true) asked += 1
  }
  return asked
}
