import { v7 as uuidv7 } from 'uuid'

import { eq, lt, sql } from 'drizzle-orm'

import type {
  AthleteScope,
  Transaction,
  UserScope,
} from '@/domain/db/connection'
import { type Copier, copied } from '@/domain/db/copier'
import { type Eraser, eraserOf, tableName } from '@/domain/db/eraser'

import { addSynthetic, type AddedSynthetic } from './app/add-synthetic'
import { setAvailability as setAvailabilityWith } from './app/availability'
import { chooseSports as chooseSportsWith } from './app/chosen-sports'
import { athletesCommandsWith } from './app/commands'
import {
  addInterruption as addInterruptionWith,
  changeInterruption as changeInterruptionWith,
  endInterruption as endInterruptionWith,
  removeInterruption as removeInterruptionWith,
  takeDayOut as takeDayOutWith,
} from './app/interruptions'
import type { Outcome } from './app/outcome'
import {
  keepTimeZone as keepTimeZoneWith,
  type KeptTimeZone,
} from './app/time-zone'
import {
  AccountErased,
  type SignInPorts,
  signIn as signInWith,
} from './app/sign-in'
import {
  postgresAthleteProfiles,
  postgresAthletesAvailability,
  postgresAthletesChosenSports,
  postgresAthletesCoachSettings,
  postgresAthletesConsents,
  postgresAthletesInterruptions,
  postgresAthletesTimeZone,
  postgresUsersAthlete,
} from './adapters/postgres'
import {
  accountHistory,
  athleteProfiles,
  athletes,
  availabilities,
  chosenSports,
  coachSettings,
  entitlements,
  erasedUsers,
  exportTokens,
  interruptions,
  sportThresholds,
  thresholdHistory,
} from './adapters/tables'
import {
  postgresAthletesExportToken,
  type StoredExportToken,
} from './adapters/export-tokens-postgres'
import {
  expiryFrom,
  exportTokenFor,
  fingerprintOf,
  SECRET_BYTES,
  userOfExportToken,
} from './domain/export-token'
import { athleteOfUser } from './queries/athlete'
import type { Availability, AvailabilityRefusal } from './domain/availability'
import type {
  ChosenSport,
  ChosenSportsRefusal,
  StrengthFocus,
} from './domain/chosen-sports'
import type {
  InterruptionChange,
  InterruptionEnd,
  InterruptionRefusal,
  InterruptionToAdd,
} from './domain/interruption'

export type { Athlete, AthleteProfile } from './domain/athlete'
export type { AddedSynthetic } from './app/add-synthetic'
export type { Outcome } from './app/outcome'
export type { KeptTimeZone } from './app/time-zone'
export { timeZoneOf, timeZonesAcrossAthletes } from './queries/time-zone'
export type {
  Availability,
  AvailabilityRefusal,
  PreferredDay,
  TimeOfDay,
  Weekday,
} from './domain/availability'
export type {
  ChosenSport,
  ChosenSportsRefusal,
  SportsChoice,
  StrengthFocus,
} from './domain/chosen-sports'
export type {
  Interruption,
  InterruptionEnd,
  InterruptionRefusal,
  InterruptionType,
  Restriction,
  StillPossibleSport,
} from './domain/interruption'
export { AccountErased }
export { athleteOfUser, currentAthlete, userOfAthlete } from './queries/athlete'
export { isExportToken, userOfExportToken } from './domain/export-token'
export type { StoredExportToken } from './adapters/export-tokens-postgres'
export { availabilityOf } from './queries/availability'
export { chosenSportsOf } from './queries/chosen-sports'
export {
  coachSettingsOf,
  proposalsOffAtOf,
  storedCoachSettingsOf,
} from './queries/coach-settings'
export { withoutDay } from './domain/interruption'
export {
  agreedToCoach,
  agreedToHealthData,
  consentsOf,
} from './queries/consents'
export {
  athletesWithoutAccess,
  entitlementOf,
  entitlementStandingOf,
  hasAccess,
  noAccessBy,
  revenueCatAccessEndedAtOf,
  storedEntitlementOf,
  type NoAccess,
  whyNoAccess,
} from './queries/entitlement'
export {
  differencesBetween,
  type EntitlementRead,
  isRenewalDue,
  standingAt,
} from './domain/entitlement'
export {
  isFromRevenueCat,
  type RevenueCatEvent,
  revenueCatEventOf,
} from './domain/revenuecat-webhook'
export {
  blockRevenueCatCustomer,
  type EntitlementRefresh,
  readRevenueCat,
  type RevenueCatAnswer,
  type RevenueCatBlock,
  RevenueCatRefused,
  type RevenueCatSettings,
} from './adapters/revenuecat'
/** The only ways an Entitlement changes: from RevenueCat, as trainwise_mirror. */
export {
  noteRevenueCatCustomer,
  storeEntitlement,
} from './adapters/entitlements'
export { forgetOldHistory, recordHistory } from './adapters/account-history'
export type { HistoryEntry } from './domain/account-history'
export { accountHistoryOf } from './queries/account-history'
export {
  interruptionsOf,
  medicalInterruptionsOf,
} from './queries/interruptions'
export { asRealAthlete, someRealAthletes } from './queries/real-athlete'
export { trackedUserOf } from './queries/tracking-choice'
export type {
  MirroredThresholds,
  SportThresholds,
  ThresholdChange,
  ThresholdSport,
  Thresholds,
  Zone,
} from './domain/thresholds'
export { sameThresholds, THRESHOLD_SPORTS } from './domain/thresholds'
export { thresholdsOf } from './queries/thresholds'
export { thresholdHistoryOf } from './queries/threshold-history'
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

// Made on the first request, so no request can reach a User without an Athlete; throws AccountErased for a User just erased.
export const signIn = async (user: UserScope): Promise<AthleteScope> =>
  (await signInWith(portsFor(user))).bound

// As signIn, saying too whether the Athlete is synthetic, so what a request logs can be left out of what is measured.
export const signInTelling = async (
  user: UserScope
): Promise<{ readonly scope: AthleteScope; readonly synthetic: boolean }> => {
  const { bound, athlete } = await signInWith(portsFor(user))
  return { scope: bound, synthetic: athlete.synthetic }
}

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

// Replaces the Chosen Sports as a whole; choosing the same ones again changes nothing.
export const chooseSports = (
  athlete: AthleteScope,
  sports: readonly ChosenSport[],
  focus?: StrengthFocus
): Promise<Outcome<ChosenSportsRefusal>> =>
  chooseSportsWith(postgresAthletesChosenSports(athlete), sports, focus)

export const addInterruption = (
  athlete: AthleteScope,
  interruption: InterruptionToAdd
): Promise<Outcome<InterruptionRefusal>> =>
  addInterruptionWith(postgresAthletesInterruptions(athlete), interruption)

export const changeInterruption = (
  athlete: AthleteScope,
  interruption: InterruptionChange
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

/** Takes a day out of an Interruption, as accepting a Proposal to train on it does. */
export const takeDayOutOfInterruption = (
  athlete: AthleteScope,
  change: {
    readonly id: string
    readonly day: string
    readonly splitId: string
  }
): Promise<void> =>
  takeDayOutWith(postgresAthletesInterruptions(athlete), change)

/** Stores the IANA zone the phone sent, when it knows it; an unknown one keeps the last good zone. */
export const keepTimeZone = (
  athlete: AthleteScope,
  sent: string
): Promise<KeptTimeZone> =>
  keepTimeZoneWith(postgresAthletesTimeZone(athlete), sent)

/** The Commands this context owns, for the API's registry. */
export const athletesCommands = athletesCommandsWith<AthleteScope>({
  availability: postgresAthletesAvailability,
  chosenSports: postgresAthletesChosenSports,
  coachSettings: postgresAthletesCoachSettings,
  interruptions: postgresAthletesInterruptions,
  consents: postgresAthletesConsents,
})

/** The Athlete's Export Token, without the token, or undefined with none. */
export const exportTokenOf = (
  athlete: AthleteScope
): Promise<StoredExportToken | undefined> =>
  postgresAthletesExportToken(athlete).current()

/**
 * Makes the Athlete a new Export Token for their User, replacing any before
 * it, and answers the token itself, which only its fingerprint outlives.
 */
export const makeExportToken = async (
  athlete: AthleteScope,
  userId: string,
  now: Date
): Promise<StoredExportToken & { readonly token: string }> => {
  const token = exportTokenFor(
    userId,
    crypto.getRandomValues(new Uint8Array(SECRET_BYTES))
  )
  const stored = {
    createdAt: now,
    expiresAt: expiryFrom(now),
    lastUsedAt: null,
  }
  await postgresAthletesExportToken(athlete).replace(
    await fingerprintOf(token),
    stored
  )
  return { ...stored, token }
}

/** Gives the Athlete's Export Token its full time again from `now`; undefined with none to renew. */
export const renewExportToken = (
  athlete: AthleteScope,
  now: Date
): Promise<StoredExportToken | undefined> =>
  postgresAthletesExportToken(athlete).renew(expiryFrom(now))

/** Notes that `token` opened an Export at `now`, which the Athlete sees on its screen. */
export const noteExportTokenUsed = async (
  athlete: AthleteScope,
  token: string,
  now: Date
): Promise<void> =>
  postgresAthletesExportToken(athlete).used(await fingerprintOf(token), now)

/** Deletes the Athlete's Export Token, so it opens nothing from now on. */
export const deleteExportToken = (athlete: AthleteScope): Promise<void> =>
  postgresAthletesExportToken(athlete).remove()

/**
 * The Athlete an Export Token opens, as the User it names, or undefined for
 * a token that is malformed, deleted, replaced or past its time, or a User
 * with no Athlete; it never makes one.
 */
export const athleteOfExportToken = async (
  user: UserScope,
  token: string,
  now: Date
): Promise<AthleteScope | undefined> => {
  if (userOfExportToken(token) !== user.userId) return undefined
  const athlete = await athleteOfUser(user)
  if (athlete === undefined) return undefined
  const scope = user.forAthlete(athlete.id)
  return (await postgresAthletesExportToken(scope).holds(
    await fingerprintOf(token),
    now
  ))
    ? scope
    : undefined
}

const profileRows = eraserOf(
  accountHistory,
  entitlements,
  exportTokens,
  interruptions,
  availabilities,
  chosenSports,
  coachSettings,
  sportThresholds,
  thresholdHistory,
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

export const athletesCopier: Copier = [
  copied(athletes, { whose: (athleteId) => eq(athletes.id, athleteId) }),
  copied(athleteProfiles),
  copied(accountHistory),
  copied(entitlements),
  copied(exportTokens, { leaveOut: ['tokenHash'] }),
  copied(availabilities),
  copied(chosenSports),
  copied(coachSettings),
  copied(interruptions),
  copied(sportThresholds),
  copied(thresholdHistory),
]

/** Remembers, in the erasing transaction, that its User was erased, so signIn refuses their session. */
export const rememberErased = async ({ tx }: AthleteScope): Promise<void> => {
  await tx.execute(
    sql`insert into ${erasedUsers} (user_id) values (current_setting('app.user_id'))`
  )
}

/** As trainwise_erasure, whose policy lets it delete only a row older than a day. */
export const forgetErased = async (tx: Transaction): Promise<number> => {
  const deleted = await tx
    .delete(erasedUsers)
    .where(lt(erasedUsers.erasedAt, sql`now() - interval '1 day'`))
  return deleted.rowCount ?? 0
}
