import { asRealAthlete } from '@/domain/contexts/athletes'
import {
  athletesConnectedToHevy,
  type ImportSettings,
  syncExerciseListOf,
  syncHevyWorkoutsOf,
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

// Reading the same workouts twice stores nothing new, so a second delivery that gets this far does no harm.
export const deliverHevyRead = async (
  connection: JobsConnection,
  settings: ImportSettings,
  message: QueuedMessage
): Promise<{
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome: string
}> => {
  // An Update asks again every few minutes, so only the newest read asks Hevy.
  if (await hasLaterAbout(connection, message))
    return {
      delivered: await handleOnce(connection, message, noWork),
      outcome: 'a later message reads',
    }
  const reading = await syncHevyWorkoutsOf(
    connection,
    message.athleteId,
    settings
  )
  if (reading.outcome === 'unavailable')
    throw new RetryLater('HevyUnavailable', reading.retryAfterSeconds)
  return {
    delivered: await handleOnce(connection, message, noWork),
    outcome: reading.outcome,
  }
}

// Reading the list again replaces the copy with the same list, so a second delivery that gets this far does no harm.
export const deliverExerciseListRead = async (
  connection: JobsConnection,
  settings: ImportSettings,
  message: QueuedMessage
): Promise<{
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome: string
}> => {
  if (await hasLaterAbout(connection, message))
    return {
      delivered: await handleOnce(connection, message, noWork),
      outcome: 'a later message reads',
    }
  const reading = await syncExerciseListOf(
    connection,
    message.athleteId,
    settings
  )
  if (reading.outcome === 'unavailable')
    throw new RetryLater('HevyUnavailable', reading.retryAfterSeconds)
  return {
    delivered: await handleOnce(connection, message, noWork),
    outcome: reading.outcome,
  }
}

// Named after the Athlete and the day, so a retried step records nothing new.
export const askForHevyReads = async (
  connection: JobsConnection,
  day: string
): Promise<number> => {
  const connected = await connection.acrossAthletes(athletesConnectedToHevy)
  let asked = 0
  for (const athleteId of connected) {
    const recorded = await asRealAthlete(connection, athleteId, (athlete) =>
      recordMessage(
        { ...athlete, relayAfterCommit: () => {} },
        {
          type: 'sync hevy workouts',
          payload: {},
          id: messageIdFor(`sync-hevy-workouts:${athleteId}:${day}`),
        }
      ).then(() => true)
    )
    if (recorded === true) asked += 1
  }
  return asked
}
