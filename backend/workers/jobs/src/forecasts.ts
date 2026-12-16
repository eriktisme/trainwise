import {
  asRealAthlete,
  timeZonesAcrossAthletes,
} from '@/domain/contexts/athletes'
import {
  athletesWithApprovedPlans,
  athletesWithGoalEventsFrom,
  offerRaceRecovery,
  updateForecasts,
} from '@/domain/contexts/planning'
import type { JobsConnection } from '@/domain/db/connection'
import {
  handleOnce,
  hasLaterAbout,
  messageIdFor,
  type QueuedMessage,
  recordHandledIn,
  recordMessage,
} from '@/domain/outbox'

import { dayIn } from '@/domain/platform/time-zone'

import { askEach, reachedMatchingHour } from './matching'

/** Rolls back Forecasts whose message turned out to be handled already. */
class AlreadyHandled extends Error {
  override readonly name = 'AlreadyHandled'
}

const noWork = async () => {}

/*
 * Works out the Athlete's Forecasts again after something they rest on
 * changed, then offers recovery from a Goal Event just raced, since every
 * matching asks for this. The Forecasts, the Proposal and the record that
 * the message was handled commit in one transaction, the Athlete's, so a
 * message delivered twice works them out once; working them out again would
 * only replace today's anyway. It acts for the Athlete only through
 * asRealAthlete, never for a Synthetic one.
 */
export const deliverUpdateForecasts = async (
  connection: JobsConnection,
  message: QueuedMessage
): Promise<{
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome: string
}> => {
  // A burst of Activities, an Import or the nightly run asks many times; the latest alone works them out.
  if (await hasLaterAbout(connection, message))
    return {
      delivered: await handleOnce(connection, message, noWork),
      outcome: 'a later message works them out',
    }
  const outcome = await asRealAthlete(
    connection,
    message.athleteId,
    async (athlete) => {
      const kept = await updateForecasts(athlete)
      const recovering = (await offerRaceRecovery(athlete)).filter(
        ({ proposal }) => proposal.status === 'drafted'
      ).length
      if (!(await recordHandledIn(athlete, message.id)))
        throw new AlreadyHandled()
      return recovering === 0
        ? `${kept} kept`
        : `${kept} kept, ${recovering} recovery offered`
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

const twoDaysBefore = (day: string): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) - 2 * DAY_MS)
    .toISOString()
    .slice(0, 10)

const recordAsk =
  (connection: JobsConnection) =>
  ({ athleteId, key }: { athleteId: string; key: string }) =>
    asRealAthlete(connection, athleteId, (athlete) =>
      recordMessage(
        { ...athlete, relayAfterCommit: () => {} },
        { type: 'update forecasts', payload: {}, id: messageIdFor(key) }
      )
    )

// With a Goal Event from `from` on and no approved Season Plan: matching, asked for the others at the same run, asks for their Forecasts after it.
const unplannedWithGoalEventsFrom = async (
  connection: JobsConnection,
  from: string
): Promise<string[]> => {
  const planned = new Set(
    await connection.acrossAthletes(athletesWithApprovedPlans)
  )
  return (
    await connection.acrossAthletes((tx) =>
      athletesWithGoalEventsFrom(tx, from)
    )
  ).filter((athleteId) => !planned.has(athleteId))
}

/*
 * Asks, once a night, for the Forecasts of every real Athlete with a Goal
 * Event from two days before on and no approved Season Plan, so each moves
 * with the days to go even when nothing else changed, and one whose Goal
 * Event has passed in every time zone loses its Forecasts. One message
 * each, with an ID made from the Athlete and the day, so a retried step
 * records nothing new.
 */
export const askForForecasts = async (
  connection: JobsConnection,
  day: string
): Promise<number> => {
  return askEach(
    (await unplannedWithGoalEventsFrom(connection, twoDaysBefore(day))).map(
      (athleteId) => ({
        athleteId,
        key: `update-forecasts:${athleteId}:${day}`,
      })
    ),
    recordAsk(connection)
  )
}

/*
 * Asks, every hour, for the Forecasts of every real Athlete with a Goal
 * Event ahead and no approved Season Plan whose day reached 04:00 where
 * they are, as matching does for the others, so
 * a new day's Forecast is there by their morning: the nightly run, at 03:30
 * UTC, falls on the evening before in the Americas. Only Athletes whose
 * phone sent a time zone. One Athlete's failure is handed to `failed` and
 * never stops the others.
 */
export const askForDailyForecasts = async (
  connection: JobsConnection,
  at: Date,
  failed: (error: unknown) => void
): Promise<number> => {
  const ahead = await unplannedWithGoalEventsFrom(
    connection,
    twoDaysBefore(at.toISOString().slice(0, 10))
  )
  const zones = await connection.acrossAthletes(timeZonesAcrossAthletes)
  return askEach(
    ahead.flatMap((athleteId) => {
      const timeZone = zones.get(athleteId)
      return timeZone !== undefined && reachedMatchingHour(at, timeZone)
        ? [
            {
              athleteId,
              key: `forecast-each-day:${athleteId}:${dayIn(at, timeZone)}`,
            },
          ]
        : []
    }),
    recordAsk(connection),
    failed
  )
}
