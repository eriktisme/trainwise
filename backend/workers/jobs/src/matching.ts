import { asRealAthlete } from '@/domain/contexts/athletes'
import { workoutsPlannedBetween } from '@/domain/contexts/planning'
import { athletesConnectedToIntervals } from '@/domain/contexts/providers'
import { matchActivities } from '@/domain/contexts/training'
import type { JobsConnection } from '@/domain/db/connection'
import {
  handleOnce,
  messageIdFor,
  type QueuedMessage,
  recordHandledIn,
  recordMessage,
} from '@/domain/outbox'

/** Rolls back matching whose message turned out to be handled already. */
class AlreadyHandled extends Error {
  override readonly name = 'AlreadyHandled'
}

const noWork = async () => {}

const isDay = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)

/*
 * Matches the Athlete's Activities to their Workouts, over the days the
 * message names and the last weeks, and marks the Workouts missed whose day
 * has ended without one. The matching and the record that the message was
 * handled commit in one transaction, the Athlete's, so a message delivered
 * twice matches once; matching again would change nothing anyway. It acts
 * for the Athlete only through asRealAthlete, never for a Synthetic one.
 */
export const deliverMatchActivities = async (
  connection: JobsConnection,
  message: QueuedMessage
): Promise<{
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome: string
}> => {
  const { from, until } = message.payload
  const stored = isDay(from) && isDay(until) ? { from, until } : undefined
  const outcome = await asRealAthlete(
    connection,
    message.athleteId,
    async (athlete) => {
      const matched = await matchActivities(
        athlete,
        (first, last) => workoutsPlannedBetween(athlete, first, last),
        stored
      )
      if (!(await recordHandledIn(athlete, message.id)))
        throw new AlreadyHandled()
      return `${matched.changed} changed, ${matched.missed} missed`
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

/*
 * Asks every real Athlete whose Connection still works to be matched once
 * a night, so a Workout whose day ended with no Activity is marked missed
 * even when nothing arrived. One message each, with an ID made from the
 * Athlete and the day, so a retried step records nothing new.
 */
export const askForMatching = async (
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
          type: 'match activities',
          payload: {},
          id: messageIdFor(`match-activities:${athleteId}:${day}`),
        }
      )
    )
    if (recorded === true) asked += 1
  }
  return asked
}
