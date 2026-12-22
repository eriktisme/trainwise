import {
  athletesConnectedToHevy,
  type ImportSettings,
  syncExerciseListOf,
  syncHevyWorkoutsOf,
} from '@/domain/contexts/providers'
import type { JobsConnection } from '@/domain/db/connection'
import { handleOnce, hasLaterAbout, type QueuedMessage } from '@/domain/outbox'

import { askEveryoneFor } from './asks'
import type { Delivered } from './handled'
import { RetryLater } from './retry'

const noWork = async () => {}

/** How a run with Hevy ended, for the log, with Hevy's status when it refused a request, and never a token. */
export const hevyOutcomeOf = (ended: {
  readonly outcome: string
  readonly status?: number
}): string =>
  ended.status === undefined
    ? ended.outcome
    : `${ended.outcome} ${ended.status}`

// Reading the same workouts twice stores nothing new, so a second delivery that gets this far does no harm.
export const deliverHevyRead = async (
  connection: JobsConnection,
  settings: ImportSettings,
  message: QueuedMessage
): Promise<Delivered> => {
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
    outcome: hevyOutcomeOf(reading),
  }
}

// Reading the list again replaces the copy with the same list, so a second delivery that gets this far does no harm.
export const deliverExerciseListRead = async (
  connection: JobsConnection,
  settings: ImportSettings,
  message: QueuedMessage
): Promise<Delivered> => {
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
    outcome: hevyOutcomeOf(reading),
  }
}

// Named after the Athlete and the day, so a retried step records nothing new.
export const askForHevyReads = async (
  connection: JobsConnection,
  day: string
): Promise<number> => {
  const connected = await connection.acrossAthletes(athletesConnectedToHevy)
  return askEveryoneFor(connection, connected, 'sync hevy workouts', day)
}
