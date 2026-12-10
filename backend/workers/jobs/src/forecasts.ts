import { asRealAthlete } from '@/domain/contexts/athletes'
import {
  athletesWithGoalEventsFrom,
  updateForecasts,
} from '@/domain/contexts/planning'
import type { JobsConnection } from '@/domain/db/connection'
import {
  handleOnce,
  messageIdFor,
  type QueuedMessage,
  recordHandledIn,
  recordMessage,
} from '@/domain/outbox'

import { askEach } from './matching'

/** Rolls back Forecasts whose message turned out to be handled already. */
class AlreadyHandled extends Error {
  override readonly name = 'AlreadyHandled'
}

const noWork = async () => {}

/*
 * Works out the Athlete's Forecasts again after something they rest on
 * changed. The Forecasts and the record that the message was handled commit
 * in one transaction, the Athlete's, so a message delivered twice works them
 * out once; working them out again would only replace today's anyway. It
 * acts for the Athlete only through asRealAthlete, never for a Synthetic one.
 */
export const deliverUpdateForecasts = async (
  connection: JobsConnection,
  message: QueuedMessage
): Promise<{
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome: string
}> => {
  const outcome = await asRealAthlete(
    connection,
    message.athleteId,
    async (athlete) => {
      const kept = await updateForecasts(athlete)
      if (!(await recordHandledIn(athlete, message.id)))
        throw new AlreadyHandled()
      return `${kept} kept`
    }
  ).catch((error: unknown) => {
    if (error instanceof AlreadyHandled) return 'already handled'
    throw error
  })
  // A Synthetic Athlete, or a repeat, is only recorded or counted, as handleOnce does.
  if (outcome === undefined || outcome === 'already handled')
    return {
      delivered: await handleOnce(connection, message, noWork),
      outcome: outcome ?? 'not a real athlete',
    }
  return { delivered: 'handled', outcome }
}

const DAY_MS = 86_400_000

/*
 * Asks, once a night, for the Forecasts of every real Athlete with a Goal
 * Event from two days before on, so each moves with the days to go even
 * when nothing else changed, and one whose Goal Event has passed in every
 * time zone loses its Forecasts. One message each, with an ID made from the
 * Athlete and the day, so a retried step records nothing new.
 */
export const askForForecasts = async (
  connection: JobsConnection,
  day: string
): Promise<number> => {
  const from = new Date(Date.parse(`${day}T00:00:00Z`) - 2 * DAY_MS)
    .toISOString()
    .slice(0, 10)
  return askEach(
    (
      await connection.acrossAthletes((tx) =>
        athletesWithGoalEventsFrom(tx, from)
      )
    ).map((athleteId) => ({
      athleteId,
      key: `update-forecasts:${athleteId}:${day}`,
    })),
    ({ athleteId, key }) =>
      asRealAthlete(connection, athleteId, (athlete) =>
        recordMessage(
          { ...athlete, relayAfterCommit: () => {} },
          { type: 'update forecasts', payload: {}, id: messageIdFor(key) }
        )
      )
  )
}
