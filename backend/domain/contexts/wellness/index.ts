import { agreedToHealthData, timeZoneOf } from '@/domain/contexts/athletes'
import { checkInDayOf } from '@/domain/contexts/planning'
import { type CommandHandlers, refusedForNow } from '@/domain/contexts/sync'
import { trainingLoadsBetween } from '@/domain/contexts/training'
import type { AthleteScope } from '@/domain/db/connection'
import { type Copier, copied } from '@/domain/db/copier'
import { eraserOf } from '@/domain/db/eraser'

import { postgresCheckIns } from './adapters/check-ins-postgres'
import { checkIns, fetches, measures, readiness } from './adapters/tables'
import { postgresPhoneWellness } from './adapters/postgres'
import { postgresReadiness } from './adapters/readiness-postgres'
import * as asking from './app/check-ins'
import type {
  CheckInGiven,
  CheckInRecorded,
  StoredCheckIn,
} from './app/check-ins'
import * as judging from './app/readiness'
import * as receiving from './app/record-wellness'
import type { Deciding, Loads, StoredReadiness } from './app/readiness'
import type { WellnessDay } from './domain/wellness'
import { wellnessOf } from './queries/wellness'

export type {
  Measure,
  ProviderWellnessDay,
  Recording,
  WellnessDay,
  WellnessFetch,
  WellnessSource,
  WellnessValue,
  WellnessWindow,
} from './domain/wellness'
export type { Deciding, Loads, StoredReadiness } from './app/readiness'
export type {
  CheckInGiven,
  CheckInRecorded,
  CheckInRefusal,
  StoredCheckIn,
} from './app/check-ins'
export { readinessLoadsWindow } from './app/readiness'
export { MEASURE_RULES, MEASURES } from './domain/wellness'
export {
  recordWellnessFrom,
  removeWellnessOfOtherAccounts,
} from './adapters/postgres'
export { hasMeasure, wellnessOf } from './queries/wellness'
export { judgementsBetween } from './queries/readiness'
export { checkInsAskedOf, readinessJudgedOf } from './queries/support'

/**
 * The Athlete's Readiness today, worked out again from their Wellness, Form
 * and Check-in answers and stored when it moved, with their Wellness of the
 * week up to it and today's Check-in. A caller that knows the time zone, or
 * read the Activities already, passes them; otherwise they are read here.
 * Given `deciding`, it decides today's Check-in if it is not yet decided.
 */
export const readinessToday = async (
  athlete: AthleteScope,
  {
    now,
    timeZone,
    loads,
    deciding,
  }: {
    readonly now: Date
    readonly timeZone?: string | null
    readonly loads?: Loads
    readonly deciding?: Deciding
  }
): Promise<{
  stored: StoredReadiness
  week: WellnessDay[]
  checkIn: StoredCheckIn | undefined
}> =>
  judging.readinessToday(
    {
      store: postgresReadiness(athlete),
      wellnessOf: (from, to) => wellnessOf(athlete, { from, to }),
      loadsBetween: (from, until) => trainingLoadsBetween(athlete, from, until),
      checkIns: postgresCheckIns(athlete),
      checkInDay: (day) => checkInDayOf(athlete, day),
    },
    {
      now,
      timeZone:
        timeZone === undefined
          ? ((await timeZoneOf(athlete)) ?? null)
          : timeZone,
      loads,
      deciding,
    }
  )

/**
 * The Athlete's answers to a Check-in, as the `recordCheckIn` Command
 * carries them, made at `createdAt`; soreness that hurts goes to
 * `reportPain`, the pain rule planning owns.
 */
export const recordCheckIn = async <Pain extends { readonly id: string }>(
  athlete: AthleteScope,
  given: CheckInGiven<Pain>,
  { createdAt }: { readonly createdAt: Date },
  { reportPain }: { readonly reportPain: (pain: Pain) => Promise<void> }
): Promise<CheckInRecorded> =>
  asking.recordCheckIn(
    {
      checkIns: postgresCheckIns(athlete),
      reportPain,
      timeZone: (await timeZoneOf(athlete)) ?? null,
    },
    given,
    // The phone's clock, never ahead of the server's.
    new Date(Math.min(createdAt.getTime(), Date.now()))
  )

/** The Commands this context owns besides `recordCheckIn`, which the API joins to the pain rule. */
export const wellnessCommands = {
  // Readiness takes it in on the Update the phone asks for next.
  recordWellness: async (athlete, payload) =>
    // Not remembered, so the same summaries are taken once the Athlete agrees.
    (await agreedToHealthData(athlete))
      ? receiving.recordWellness(
          postgresPhoneWellness(athlete),
          payload,
          new Date()
        )
      : refusedForNow(
          'no health data agreement',
          'TrainWise uses Apple Health only once you agree to the use of your health data.'
        ),
} satisfies CommandHandlers<AthleteScope>

/** Deletes every day of Wellness, Readiness and Check-ins of an Athlete whose account is erased. */
export const wellnessEraser = eraserOf(measures, fetches, readiness, checkIns)

export const wellnessCopier: Copier = [
  copied(measures),
  copied(fetches),
  copied(readiness, { leaveOut: ['engineInputHash'] }),
  copied(checkIns),
]
