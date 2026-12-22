import {
  type Consent,
  type ConsentAnswer,
  DEFAULT_COACH_SETTINGS,
} from '@repo/contracts'
import { and, eq, sql } from 'drizzle-orm'

import type { AthleteScope, UserScope } from '@/domain/db/connection'

import type { Athlete } from '../domain/athlete'
import { recordMessage } from '@/domain/outbox'

import type { AthletesTimeZone } from '../app/time-zone'
import { currentAthlete } from '../queries/athlete'
import type {
  AthleteProfiles,
  AthletesAvailability,
  AthletesChosenSports,
  AthletesCoachSettings,
  AthletesConsents,
  AthletesInterruptions,
  UsersAthlete,
} from '../app/ports'
import { availabilityOf } from '../queries/availability'
import { chosenSportsOf } from '../queries/chosen-sports'
import { consentsOf } from '../queries/consents'
import { storedCoachSettingsOf } from '../queries/coach-settings'
import { INTERRUPTION } from '../queries/interruptions'
import { rememberedTimeZone } from '../queries/time-zone'
import {
  athleteProfiles,
  athletes,
  availabilities,
  chosenSports,
  coachSettings,
  erasedUsers,
  interruptions,
} from './tables'

const toAthlete = (row: typeof athletes.$inferSelect): Athlete => ({
  id: row.id,
  synthetic: row.synthetic,
  createdAt: row.createdAt,
})

// Filters even though row-level security would too, so either alone holds.
export const postgresUsersAthlete = ({
  tx,
  userId,
}: UserScope): UsersAthlete => ({
  findOrAdd: async (candidate) => {
    const read = async () => {
      const [found] = await tx
        .select()
        .from(athletes)
        .where(eq(athletes.userId, userId))
      return found
    }
    // Read first, since all but a User's first request find one: one round trip, not two.
    const existing = await read()
    if (existing !== undefined)
      return { outcome: 'found', athlete: toAthlete(existing) }
    // Concurrent first requests: the unique user_id makes the later ones wait, then add nothing.
    const [added] = await tx
      .insert(athletes)
      .values({ ...candidate, userId })
      .onConflictDoNothing({ target: athletes.userId })
      .returning()
    if (added !== undefined)
      return { outcome: 'added', athlete: toAthlete(added) }
    const found = await read()
    if (found === undefined)
      throw new Error('The User has an Athlete that cannot be read.')
    return { outcome: 'found', athlete: toAthlete(found) }
  },
  wasErased: async () => {
    const [erased] = await tx
      .select({ userId: erasedUsers.userId })
      .from(erasedUsers)
      .where(eq(erasedUsers.userId, userId))
    return erased !== undefined
  },
})

export const postgresAthleteProfiles = ({
  tx,
  athleteId,
}: AthleteScope): AthleteProfiles => ({
  addEmpty: async () => {
    // Only athlete_id, the one column the API may insert; Drizzle's insert would name every column, even as default.
    await tx.execute(
      sql`insert into ${athleteProfiles} (athlete_id) values (${athleteId})`
    )
  },
})

export const postgresAthletesTimeZone = (
  scope: AthleteScope
): AthletesTimeZone => ({
  set: async (timeZone) => {
    rememberedTimeZone.forget(scope.athleteId)
    // Writes only when it moved, so an Update from a phone that stayed put changes no row.
    const changed = await scope.tx
      .update(athleteProfiles)
      .set({ timeZone })
      .where(
        and(
          eq(athleteProfiles.athleteId, scope.athleteId),
          sql`${athleteProfiles.timeZone} is distinct from ${timeZone}`
        )
      )
    return (changed.rowCount ?? 0) > 0
  },
  followDays: async () => {
    // A Synthetic Athlete has no watch, and no job acts for one.
    if ((await currentAthlete(scope)).synthetic) return
    await recordMessage(scope, { type: 'deliver workouts', payload: {} })
    await recordMessage(scope, { type: 'match activities', payload: {} })
  },
})

const COLUMNS = {
  'health data': (answer: ConsentAnswer, at: Date) => ({
    healthDataAgreedAt: at,
    healthDataWording: answer.wording,
  }),
  coach: (answer: ConsentAnswer, at: Date) => ({
    coachAgreed: answer.agreed,
    coachAnsweredAt: at,
    coachWording: answer.wording,
  }),
  'app use': (answer: ConsentAnswer, at: Date) => ({
    trackingChoice: answer.agreed ? ('granted' as const) : ('denied' as const),
    trackingAnsweredAt: at,
    trackingWording: answer.wording,
  }),
} satisfies Record<Consent, unknown>

export const postgresAthletesConsents = (
  scope: AthleteScope
): AthletesConsents => ({
  read: () => consentsOf(scope),
  record: async (consent, answer, at) => {
    await scope.tx
      .update(athleteProfiles)
      .set(COLUMNS[consent](answer, at))
      .where(eq(athleteProfiles.athleteId, scope.athleteId))
  },
})

const MINUTES_PER_HOUR = 60

export const postgresAthletesAvailability = (
  athlete: AthleteScope
): AthletesAvailability => ({
  read: () => availabilityOf(athlete),
  set: async ({ hoursPerWeek, preferredDays, doubleDays, gymAccess }) => {
    const row = {
      minutesPerWeek: hoursPerWeek * MINUTES_PER_HOUR,
      preferredDays,
      doubleDays,
      gymAccess,
    }
    await athlete.tx
      .insert(availabilities)
      .values({ athleteId: athlete.athleteId, ...row })
      .onConflictDoUpdate({ target: availabilities.athleteId, set: row })
  },
})

export const postgresAthletesChosenSports = (
  athlete: AthleteScope
): AthletesChosenSports => ({
  read: () => chosenSportsOf(athlete),
  set: async ({ sports, strengthFocus }) => {
    await athlete.tx
      .insert(chosenSports)
      .values({ athleteId: athlete.athleteId, sports, strengthFocus })
      .onConflictDoUpdate({
        target: chosenSports.athleteId,
        set: { sports, strengthFocus },
      })
  },
})

export const postgresAthletesCoachSettings = (
  athlete: AthleteScope
): AthletesCoachSettings => ({
  read: () => storedCoachSettingsOf(athlete, 'update'),
  change: async (changes) => {
    const set = {
      ...changes,
      ...(changes.prepareProposals === undefined
        ? {}
        : { proposalsOffAt: changes.prepareProposals ? null : new Date() }),
    }
    await athlete.tx
      .insert(coachSettings)
      .values({
        athleteId: athlete.athleteId,
        ...DEFAULT_COACH_SETTINGS,
        ...set,
      })
      .onConflictDoUpdate({ target: coachSettings.athleteId, set })
  },
  answerMissedWorkouts: async () => {
    if ((await currentAthlete(athlete)).synthetic) return
    await recordMessage(athlete, {
      type: 'answer missed workouts',
      payload: {},
    })
  },
})

export const postgresAthletesInterruptions = ({
  tx,
  athleteId,
}: AthleteScope): AthletesInterruptions => ({
  find: async (id) => {
    const [found] = await tx
      .select(INTERRUPTION)
      .from(interruptions)
      .where(
        and(eq(interruptions.id, id), eq(interruptions.athleteId, athleteId))
      )
      .for('update')
    return found
  },
  add: async (interruption) => {
    // Another Athlete's row with this ID is hidden by row-level security, yet still blocks the insert.
    const [added] = await tx
      .insert(interruptions)
      .values({
        ...interruption,
        stillPossible: [...interruption.stillPossible],
        athleteId,
      })
      .onConflictDoNothing({ target: interruptions.id })
      .returning({ id: interruptions.id })
    if (added !== undefined) return 'added'
    const [own] = await tx
      .select({ id: interruptions.id })
      .from(interruptions)
      .where(
        and(
          eq(interruptions.id, interruption.id),
          eq(interruptions.athleteId, athleteId)
        )
      )
    return own === undefined ? 'taken' : 'already-added'
  },
  replace: async ({
    id,
    type,
    startsOn,
    endsOn,
    restriction,
    easeBack,
    stillPossible,
  }) => {
    await tx
      .update(interruptions)
      .set({
        type,
        startsOn,
        endsOn,
        restriction,
        easeBack,
        stillPossible: [...stillPossible],
      })
      .where(
        and(eq(interruptions.id, id), eq(interruptions.athleteId, athleteId))
      )
  },
  remove: async (id) => {
    await tx
      .delete(interruptions)
      .where(
        and(eq(interruptions.id, id), eq(interruptions.athleteId, athleteId))
      )
  },
})
