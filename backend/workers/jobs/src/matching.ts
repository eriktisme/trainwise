import {
  asRealAthlete,
  timeZoneOf,
  timeZonesAcrossAthletes,
} from '@/domain/contexts/athletes'
import {
  athletesWithApprovedPlans,
  closeWeeks,
  offerMoreAvailability,
  redraftForHistory,
  workoutsPlannedBetween,
} from '@/domain/contexts/planning'
import { matchActivities } from '@/domain/contexts/training'
import type { JobsConnection } from '@/domain/db/connection'
import {
  handleOnce,
  messageIdFor,
  type QueuedMessage,
  recordHandledIn,
  recordMessage,
} from '@/domain/outbox'
import { dayIn } from '@/domain/platform/time-zone'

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
 * twice matches once; matching again would change nothing anyway. In the
 * same transaction it judges each Week closed since, kept or not, offers
 * more Availability after two Weeks well over plan, and asks for the
 * Athlete's Forecasts to be worked out again, and, when Activities stored or removed
 * fall before an approved Season Plan's first day, for it to be drafted
 * again; a repeat rolls all of it back. It acts for the
 * Athlete only through asRealAthlete, never for a Synthetic one.
 */
export const deliverMatchActivities = async (
  connection: JobsConnection,
  message: QueuedMessage
): Promise<{
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome: string
}> => {
  const { from, until } = message.payload
  const days = isDay(from) && isDay(until) ? { from, until } : undefined
  const outcome = await asRealAthlete(
    connection,
    message.athleteId,
    async (athlete) => {
      const matched = await matchActivities(
        athlete,
        (first, last) => workoutsPlannedBetween(athlete, first, last),
        await timeZoneOf(athlete),
        days
      )
      // The hourly run matches each Athlete at 04:00 where they are, which closes Sunday's Week on Monday morning.
      const closed = await closeWeeks(athlete)
      await offerMoreAvailability(athlete, closed)
      // A late Activity, dated before an approved plan's first day, reaches it only through a redraft.
      const redraft =
        days !== undefined &&
        message.payload.stored === true &&
        (await redraftForHistory(athlete, days.from))
      // Matching follows every new Activity and every approved Version, each of which moves a Forecast.
      await recordMessage(athlete, { type: 'update forecasts', payload: {} })
      if (!(await recordHandledIn(athlete, message.id)))
        throw new AlreadyHandled()
      return `${matched.changed} changed, ${matched.missed} missed, ${closed.length} Weeks closed${redraft ? ', redraft asked' : ''}`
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

// One message each, recorded as its Athlete, with an ID that makes a repeated ask record nothing new.
const recordAsk =
  (connection: JobsConnection) =>
  ({ athleteId, key }: Ask): Promise<boolean | undefined> =>
    asRealAthlete(connection, athleteId, (athlete) =>
      recordMessage(
        { ...athlete, relayAfterCommit: () => {} },
        { type: 'match activities', payload: {}, id: messageIdFor(key) }
      )
    )

interface Ask {
  readonly athleteId: string
  readonly key: string
}

/** Records each ask and counts the new ones; given `failed`, one Athlete's failure is handed to it and the rest are still asked. */
export const askEach = async (
  asks: readonly Ask[],
  record: (ask: Ask) => Promise<boolean | undefined>,
  failed?: (error: unknown) => void
): Promise<number> => {
  let asked = 0
  for (const ask of asks) {
    const recorded = await record(ask).catch((error: unknown) => {
      if (failed === undefined) throw error
      failed(error)
      return false
    })
    if (recorded === true) asked += 1
  }
  return asked
}

/*
 * Asks every real Athlete with an approved Season Plan, connected or not,
 * to be matched once a night, so a Workout whose day ended with no Activity
 * is marked missed even when nothing arrived. One message each, with an ID made from the
 * Athlete and the day, so a retried step records nothing new.
 */
export const askForMatching = async (
  connection: JobsConnection,
  day: string
): Promise<number> =>
  askEach(
    (await connection.acrossAthletes(athletesWithApprovedPlans)).map(
      (athleteId) => ({
        athleteId,
        key: `match-activities:${athleteId}:${day}`,
      })
    ),
    recordAsk(connection)
  )

const HOUR_MS = 60 * 60 * 1000
// Late enough that a Workout done in the evening, whose watch syncs after midnight, has usually arrived.
const MATCH_AT_HOUR = 4

// The Athlete's day that reached MATCH_AT_HOUR at `at`, counting elapsed hours, so a clock change moves it by an hour at most.
const dayMatchedAt = (at: Date, timeZone: string): string =>
  dayIn(new Date(at.getTime() - MATCH_AT_HOUR * HOUR_MS), timeZone)

/** Whether the Athlete's day reached 04:00 since the hourly run before `at`, which finds it in zones a half or quarter hour off too. */
export const reachedMatchingHour = (at: Date, timeZone: string): boolean =>
  dayMatchedAt(at, timeZone) !==
  dayMatchedAt(new Date(at.getTime() - HOUR_MS), timeZone)

/*
 * Asks, every hour, for every real Athlete with an approved Season Plan
 * whose day reached 04:00 where they are, so a Workout they did not do
 * yesterday is missed early in their morning rather than at the nightly
 * run, after most late syncs. Only Athletes whose phone sent a time zone;
 * the nightly run still asks for all. One Athlete's failure is handed to
 * `failed` and never stops the others.
 */
export const askForDailyMatching = async (
  connection: JobsConnection,
  at: Date,
  failed: (error: unknown) => void
): Promise<number> => {
  const planned = await connection.acrossAthletes(athletesWithApprovedPlans)
  const zones = await connection.acrossAthletes(timeZonesAcrossAthletes)
  return askEach(
    planned.flatMap((athleteId) => {
      const timeZone = zones.get(athleteId)
      return timeZone !== undefined && reachedMatchingHour(at, timeZone)
        ? [
            {
              athleteId,
              key: `match-each-day:${athleteId}:${dayMatchedAt(at, timeZone)}`,
            },
          ]
        : []
    }),
    recordAsk(connection),
    failed
  )
}
