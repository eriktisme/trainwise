import {
  timeZoneOf,
  timeZonesAcrossAthletes,
  whyNoAccess,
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
import type { LaunchSettings } from '@/domain/platform/launch'
import { type QueuedMessage, recordMessage } from '@/domain/outbox'
import { dayIn } from '@/domain/platform/time-zone'

import { askEach, recordAsk } from './asks'
import { type Delivered, handledAsAthlete } from './handled'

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
  message: QueuedMessage,
  launch: LaunchSettings
): Promise<Delivered> => {
  const { from, until } = message.payload
  const days = isDay(from) && isDay(until) ? { from, until } : undefined
  return handledAsAthlete(connection, message, async (athlete) => {
    const matched = await matchActivities(
      athlete,
      (first, last) => workoutsPlannedBetween(athlete, first, last),
      await timeZoneOf(athlete),
      days
    )
    // The hourly run matches each Athlete at 04:00 where they are, which closes Sunday's Week on Monday morning.
    const closed = await closeWeeks(athlete)
    // Their history goes on without access; only what would change the plan stops.
    const heldBack = (await whyNoAccess(athlete, launch)) !== undefined
    if (!heldBack) await offerMoreAvailability(athlete, closed)
    // A late Activity, dated before an approved plan's first day, reaches it only through a redraft.
    const redraft =
      !heldBack &&
      days !== undefined &&
      message.payload.stored === true &&
      (await redraftForHistory(athlete, days.from))
    // Matching follows every new Activity and every approved Version, each of which moves a Forecast.
    await recordMessage(athlete, { type: 'update forecasts', payload: {} })
    return `${matched.changed} changed, ${matched.missed} missed, ${closed.length} Weeks closed${redraft ? ', redraft asked' : ''}`
  })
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
    recordAsk(connection, 'match activities')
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
    recordAsk(connection, 'match activities'),
    failed
  )
}
