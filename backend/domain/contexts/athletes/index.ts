import { v7 as uuidv7 } from 'uuid'

import { eq } from 'drizzle-orm'

import type { AthleteScope, UserScope } from '@/domain/db/connection'
import { type Eraser, eraserOf, tableName } from '@/domain/db/eraser'

import { addSynthetic, type AddedSynthetic } from './app/add-synthetic'
import { setAvailability as setAvailabilityWith } from './app/availability'
import { athletesCommandsWith } from './app/commands'
import {
  addInterruption as addInterruptionWith,
  changeInterruption as changeInterruptionWith,
  endInterruption as endInterruptionWith,
  removeInterruption as removeInterruptionWith,
} from './app/interruptions'
import type { Outcome } from './app/outcome'
import { type SignInPorts, signIn as signInWith } from './app/sign-in'
import {
  postgresAthleteProfiles,
  postgresAthletesAvailability,
  postgresAthletesInterruptions,
  postgresUsersAthlete,
} from './adapters/postgres'
import {
  athleteProfiles,
  athletes,
  availabilities,
  interruptions,
  sportThresholds,
} from './adapters/tables'
import type { Availability, AvailabilityRefusal } from './domain/availability'
import type {
  Interruption,
  InterruptionEnd,
  InterruptionRefusal,
} from './domain/interruption'

export type { Athlete, AthleteProfile } from './domain/athlete'
export type { AddedSynthetic } from './app/add-synthetic'
export type { Outcome } from './app/outcome'
export type {
  Availability,
  AvailabilityRefusal,
  PreferredDay,
  TimeOfDay,
  Weekday,
} from './domain/availability'
export type {
  Interruption,
  InterruptionEnd,
  InterruptionRefusal,
  InterruptionType,
  Restriction,
} from './domain/interruption'
export { athleteOfUser, currentAthlete } from './queries/athlete'
export { availabilityOf } from './queries/availability'
export { interruptionsOf } from './queries/interruptions'
export { asRealAthlete } from './queries/real-athlete'
export type {
  MirroredThresholds,
  SportThresholds,
  ThresholdSport,
  Thresholds,
  Zone,
} from './domain/thresholds'
export { sameThresholds, THRESHOLD_SPORTS } from './domain/thresholds'
export { thresholdsOf } from './queries/thresholds'
/** The only way a Threshold or Zone changes: copied whole from a Provider, as trainwise_mirror. */
export { mirrorThresholdsIn as mirrorThresholds } from './adapters/thresholds'

const portsFor = (user: UserScope): SignInPorts<AthleteScope> => ({
  usersAthlete: postgresUsersAthlete(user),
  bindTo: (athlete) => {
    const bound = user.forAthlete(athlete.id)
    return { bound, profiles: postgresAthleteProfiles(bound) }
  },
  // Made here, not on the phone, since no request from the app makes an Athlete.
  newAthleteId: uuidv7,
  now: () => new Date(),
})

// Made on the first request, so no request can reach a User without an Athlete.
export const signIn = (user: UserScope): Promise<AthleteScope> =>
  signInWith(portsFor(user))

// Refuses a User whose Athlete is real, so a person's training is never flagged as made up.
export const addSyntheticAthlete = (
  user: UserScope
): Promise<AddedSynthetic<AthleteScope>> => addSynthetic(portsFor(user))

// Replaces the Availability as a whole; setting the same one again changes nothing.
export const setAvailability = (
  athlete: AthleteScope,
  availability: Availability
): Promise<Outcome<AvailabilityRefusal>> =>
  setAvailabilityWith(postgresAthletesAvailability(athlete), availability)

export const addInterruption = (
  athlete: AthleteScope,
  interruption: Interruption
): Promise<Outcome<InterruptionRefusal>> =>
  addInterruptionWith(postgresAthletesInterruptions(athlete), interruption)

export const changeInterruption = (
  athlete: AthleteScope,
  interruption: Interruption
): Promise<Outcome<InterruptionRefusal>> =>
  changeInterruptionWith(postgresAthletesInterruptions(athlete), interruption)

export const endInterruption = (
  athlete: AthleteScope,
  end: InterruptionEnd
): Promise<Outcome<InterruptionRefusal>> =>
  endInterruptionWith(postgresAthletesInterruptions(athlete), end)

export const removeInterruption = (
  athlete: AthleteScope,
  removal: { readonly id: string }
): Promise<Outcome<InterruptionRefusal>> =>
  removeInterruptionWith(postgresAthletesInterruptions(athlete), removal)

/** The Commands this context owns, for the API's registry. */
export const athletesCommands = athletesCommandsWith<AthleteScope>({
  availability: postgresAthletesAvailability,
  interruptions: postgresAthletesInterruptions,
})

const profileRows = eraserOf(
  interruptions,
  availabilities,
  sportThresholds,
  athleteProfiles
)

/**
 * Deletes everything this context keeps about an Athlete whose account is
 * erased, and the Athlete last, since current_athlete_id() finds the Athlete
 * every other context's policy names through that row.
 */
export const athletesEraser: Eraser = {
  tables: [...profileRows.tables, tableName(athletes)],
  erase: async (athlete) => {
    await profileRows.erase(athlete)
    await athlete.tx.delete(athletes).where(eq(athletes.id, athlete.athleteId))
  },
}
