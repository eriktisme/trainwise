import { asRealAthlete } from '@/domain/contexts/athletes'
import {
  athletesConnectedToHevy,
  athletesConnectedToIntervals,
  deliverHevyWorkoutsOf,
  deliverIntervalsWorkouts,
  type ImportSettings,
  type RequestBudget,
} from '@/domain/contexts/providers'
import { workoutIdOf } from '@/domain/contexts/planning'
import type { JobsConnection } from '@/domain/db/connection'
import {
  handleOnce,
  hasLaterAbout,
  messageIdFor,
  type QueuedMessage,
  recordMessage,
} from '@/domain/outbox'
import { log, OBJECTIVE_EVENTS } from '@/domain/platform/log'

import { hevyOutcomeOf } from './hevy'
import { RetryLater } from './retry'

const noWork = async () => {}

// Sending again updates the same events, so a second delivery that gets this far does no harm.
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
  // Before any retry is thrown, since a Delivery saved as failed has ended this run.
  for (const ended of delivering.ended ?? [])
    log({
      service: 'jobs',
      event: OBJECTIVE_EVENTS.workoutDeliveryEnded,
      messageId: message.id,
      athleteId: message.athleteId,
      workoutId: workoutIdOf(message.athleteId, ended.key),
      outcome: ended.status,
      ...(ended.failure === null ? {} : { reason: ended.failure }),
      inTime: ended.inTime,
    })
  // Strength goes to Hevy whatever became of the runs and rides, which a retry sends again unchanged.
  const toHevy = await deliverHevyWorkoutsOf(
    connection,
    message.athleteId,
    settings
  )
  if (delivering.outcome === 'unavailable')
    throw new RetryLater('IntervalsUnavailable', delivering.retryAfterSeconds)
  if (toHevy.outcome === 'unavailable')
    throw new RetryLater('HevyUnavailable', toHevy.retryAfterSeconds)
  // Another run is sending; this one tries again once that one is done.
  if (delivering.outcome === 'busy' || toHevy.outcome === 'busy')
    throw new RetryLater('DeliveryBusy')
  return {
    delivered: await handleOnce(connection, message, noWork),
    outcome: `${delivering.outcome}, hevy ${hevyOutcomeOf(toHevy)}`,
  }
}

// Named after the Athlete and the day, so a retried step records nothing new.
export const askForDeliveries = async (
  connection: JobsConnection,
  day: string
): Promise<number> => {
  // Once each, whether they send to Intervals.icu, Hevy or both.
  const connected = new Set([
    ...(await connection.acrossAthletes(athletesConnectedToIntervals)),
    ...(await connection.acrossAthletes(athletesConnectedToHevy)),
  ])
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
