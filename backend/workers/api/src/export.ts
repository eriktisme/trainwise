import {
  AthleteExport,
  EXPORT_VERSION,
  type ExportWorkout,
  ExportTokenState,
  MadeExportToken,
  type Target,
} from '@repo/contracts'
import type { Context } from 'hono'
import { z } from 'zod'

import {
  athleteOfExportToken,
  currentAthlete,
  deleteExportToken,
  exportTokenOf,
  isExportToken,
  makeExportToken,
  noteExportTokenUsed,
  renewExportToken,
  type StoredExportToken,
  timeZoneOf,
  userOfExportToken,
} from '@/domain/contexts/athletes'
import { planningOfRange, todayOf } from '@/domain/contexts/planning'
import { activitiesOfRange } from '@/domain/contexts/training'
import { addDays, type Workout } from '@/domain/engine'
import { log } from '@/domain/platform/log'
import type { Session } from '@/domain/platform/session'
import { dayIn, isoInstant } from '@/domain/platform/time-zone'

import { asSignedInAthlete, SERVICE, type V1, withConnection } from './requests'

/** The one route an Export Token opens. */
export const EXPORT_PATH = '/v1/export'

// Three years of Weeks, more than a season and its build-up, so one request stays a bounded read.
const MOST_EXPORT_DAYS = 3 * 371

const BEARER = /^Bearer (\S+)$/

/*
 * An Export Token opens `GET /v1/export` and nothing else: on any other
 * route or method it is refused before the route runs, so no Command, Coach
 * or Proposal route ever sees one, and a route added later is closed to it
 * too. On the Export it is checked, as the User it names, against the one
 * fingerprint that User's Athlete keeps. Answers undefined for any other
 * bearer, which `checkSession` judges as before.
 */
export const exportTokenSessionOf = async (
  c: Context<V1>
): Promise<
  | { readonly ok: true; readonly session: Session; readonly token: string }
  | { readonly ok: false; readonly reason: string }
  | undefined
> => {
  const bearer = BEARER.exec(c.req.header('Authorization') ?? '')?.[1]
  if (bearer === undefined || !isExportToken(bearer)) return undefined
  if (c.req.method !== 'GET' || c.req.path !== EXPORT_PATH)
    return { ok: false, reason: 'export token elsewhere' }
  const userId = userOfExportToken(bearer)
  if (userId === undefined) return { ok: false, reason: 'export token invalid' }
  const opens = await withConnection(c, (connection) =>
    connection.asUser(
      userId,
      async (user) =>
        (await athleteOfExportToken(user, bearer, new Date())) !== undefined
    )
  )
  return opens
    ? // Not a sign-in on a phone, and it changes nothing, so it has no session to name.
      { ok: true, session: { userId, sessionId: '' }, token: bearer }
    : { ok: false, reason: 'export token invalid' }
}

const Range = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
})

const mondayOf = (day: string): string =>
  addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7))

const targetOf = (seconds: number | null): Target =>
  seconds === null ? { kind: 'finish' } : { kind: 'time', seconds }

const workoutOf = (workout: Workout): ExportWorkout =>
  workout.kind === 'goal-event'
    ? {
        date: workout.date,
        kind: workout.kind,
        sport: workout.sport,
        minutes: null,
        trainingLoad: null,
        template: null,
        goalEventId: workout.goalEventId,
      }
    : {
        date: workout.date,
        kind: workout.kind,
        sport: workout.sport,
        minutes: workout.minutes,
        trainingLoad: workout.trainingLoad,
        template: workout.template,
        goalEventId: null,
      }

/**
 * The signed-in Athlete's Export for the Weeks holding `from` to `to`,
 * each a day: by default from the Week they joined to the one holding their
 * today. It only reads, as the same Athlete a session signs in.
 */
export const answerExport = async (c: Context<V1>) => {
  const range = Range.safeParse(c.req.query())
  if (!range.success) return c.json({ error: 'invalid range' }, 400)
  const exported = await asSignedInAthlete(c, async (athlete) => {
    const timeZone = await timeZoneOf(athlete)
    const joined = (await currentAthlete(athlete)).createdAt
    const from = mondayOf(range.data.from ?? dayIn(joined, timeZone ?? 'UTC'))
    const to = addDays(mondayOf(range.data.to ?? (await todayOf(athlete))), 6)
    if (from > to) return 'invalid range'
    if (Date.parse(to) - Date.parse(from) > MOST_EXPORT_DAYS * 86_400_000)
      return 'range too long'
    const planning = await planningOfRange(athlete, from, to, timeZone)
    const activities = await activitiesOfRange(athlete, from, to)
    const copy = AthleteExport.parse({
      version: EXPORT_VERSION,
      exportedAt: isoInstant(new Date()),
      from,
      to,
      timeZone,
      weeks: planning.weeks.map(({ week, phase, forecastMoves }) => ({
        weekOf: week.weekOf,
        kept: week.kept,
        // Whole, as the phone shows them.
        plannedLoad: Math.round(week.plannedLoad),
        doneLoad: Math.round(week.doneLoad),
        phase,
        forecastsWhenJudged: week.forecasts ?? [],
        forecastMoves,
      })),
      proposals: planning.proposals.map((proposal) => ({
        id: proposal.id,
        draftedAt: isoInstant(proposal.draftedAt),
        reasons: proposal.reasons,
        changes: proposal.changes.map(({ before, after }) => ({
          before: before === null ? null : workoutOf(before),
          after: after === null ? null : workoutOf(after),
        })),
        answer: proposal.answer,
        answeredAt:
          proposal.answeredAt === null ? null : isoInstant(proposal.answeredAt),
      })),
      thresholdProposals: planning.thresholdProposals.map((answer) => ({
        ...answer,
        answeredAt: isoInstant(answer.answeredAt),
      })),
      goalEvents: planning.goalEvents.map((event) => ({
        id: event.id,
        name: event.name,
        date: event.date,
        sport: event.sport,
        distanceMeters: event.distanceMeters,
        priority: event.priority,
        minimumTarget: targetOf(event.minimumTargetSeconds),
        stretchTarget:
          event.stretchTargetSeconds === null
            ? null
            : targetOf(event.stretchTargetSeconds),
        forecasts: event.forecasts,
      })),
      activities: activities.map(({ startedAt, match, ...activity }) => ({
        ...activity,
        startedAt: isoInstant(startedAt),
        counted: match?.status !== 'not-training',
        match,
      })),
    })
    // Last, so only an Export answered marks it, and a session's never does.
    const token = c.get('exportToken')
    if (token !== undefined)
      await noteExportTokenUsed(athlete, token, new Date())
    return copy
  })
  if (exported === 'invalid range' || exported === 'range too long')
    return c.json({ error: exported }, 400)
  return c.json(exported)
}

const tokenOf = (token: StoredExportToken) => ({
  createdAt: isoInstant(token.createdAt),
  expiresAt: isoInstant(token.expiresAt),
  lastUsedAt: token.lastUsedAt === null ? null : isoInstant(token.lastUsedAt),
})

/** The signed-in Athlete's Export Token, without the token itself. */
export const answerExportToken = async (c: Context<V1>) => {
  const token = await asSignedInAthlete(c, exportTokenOf)
  return c.json(
    ExportTokenState.parse({
      token: token === undefined ? null : tokenOf(token),
    })
  )
}

/** Makes a new Export Token, replacing any before it, and shows it this once. */
export const makeToken = async (c: Context<V1>) => {
  const made = await asSignedInAthlete(c, (athlete) =>
    makeExportToken(athlete, c.var.session.userId, new Date())
  )
  log({ service: SERVICE, event: 'export token made' })
  return c.json(MadeExportToken.parse({ ...tokenOf(made), token: made.token }))
}

/** Gives the Export Token its full time again from now. */
export const renewToken = async (c: Context<V1>) => {
  const renewed = await asSignedInAthlete(c, (athlete) =>
    renewExportToken(athlete, new Date())
  )
  if (renewed === undefined) return c.json({ error: 'no export token' }, 404)
  return c.json(ExportTokenState.parse({ token: tokenOf(renewed) }))
}

/** Deletes the Export Token, so it opens nothing from now on. */
export const deleteToken = async (c: Context<V1>) => {
  await asSignedInAthlete(c, deleteExportToken)
  log({ service: SERVICE, event: 'export token deleted' })
  return c.json(ExportTokenState.parse({ token: null }))
}
