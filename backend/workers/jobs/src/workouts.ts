import { asRealAthlete } from '@/domain/contexts/athletes'
import {
  athletesConnectedToIntervals,
  deliverIntervalsWorkouts,
  type ImportSettings,
  type RequestBudget,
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

const noWork = async () => {}

/*
 * Sends the Athlete's approved Workouts to Intervals.icu. A later message
 * for the same Athlete sends everything this one would, so only the last of
 * a burst asks. Sending again updates the same events, so a second delivery
 * that gets this far does no harm.
 */
export const deliverWorkoutsMessage = async (
  connection: JobsConnection,
  settings: ImportSettings,
  budget: RequestBudget,
  message: QueuedMessage
): Promise<{
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome: string
}> => {
  // By when each was recorded, since the nightly run's IDs are made from names.
  if (await hasLaterAbout(connection, message))
    return {
      delivered: await handleOnce(connection, message, noWork),
      outcome: 'a later message delivers',
    }
  const delivering = await deliverIntervalsWorkouts(
    connection,
    message.athleteId,
    settings,
    budget
  )
  if (delivering.outcome === 'unavailable')
    throw new RetryLater('IntervalsUnavailable', delivering.retryAfterSeconds)
  return {
    delivered: await handleOnce(connection, message, noWork),
    outcome: delivering.outcome,
  }
}

/*
 * Keeps the next seven days in step as each new day enters them, one
 * message per connected Athlete, with an ID made from the Athlete and the
 * day, so a retried step records nothing new.
 */
export const askForDeliveries = async (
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
          type: 'deliver workouts',
          payload: {},
          id: messageIdFor(`deliver-workouts:${athleteId}:${day}`),
        }
      ).then(() => true)
    )
    if (recorded === true) asked += 1
  }
  return asked
}
