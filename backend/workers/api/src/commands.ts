import {
  type Command,
  COMMAND_PAYLOADS,
  CommandAnswers,
  CommandBatch,
  type CommandName,
  errorIdentity,
} from '@repo/contracts'
import * as Sentry from '@sentry/cloudflare'
import type { Context } from 'hono'

import { v5 as uuidv5 } from 'uuid'

import {
  changeWorkoutExercisesAt,
  markExerciseAt,
  planningCommands,
  planTestRace,
  reportPain,
  todayOf,
  workoutsPlannedBetween,
} from '@/domain/contexts/planning'
import {
  answerActivityQuestion,
  explainActivity,
  hideBests,
  rateEffort,
  recordActivities,
} from '@/domain/contexts/training'
import { athletesCommands, timeZoneOf } from '@/domain/contexts/athletes'
import { hevyInUse, listedExercisesOf } from '@/domain/contexts/providers'
import { coachingCommands } from '@/domain/contexts/coaching'
import { recordCheckIn, wellnessCommands } from '@/domain/contexts/wellness'
import {
  type CommandHandler,
  type CommandHandlers,
  handleCommands,
  refusedForNow,
  syncCommands,
} from '@/domain/contexts/sync'
import type { AthleteScope } from '@/domain/db/connection'
import { seedTestSeason } from '@/domain/simulation/seed'
import { type MessageType, recordMessage } from '@/domain/outbox'
import { type LaunchSettings, launchSettingsOf } from '@/domain/platform/launch'
import { log, OBJECTIVE_EVENTS } from '@/domain/platform/log'
import { ROUTE_CONTEXT } from '@/domain/platform/sentry'

import { refusedWithoutAccess } from './read-only'
import {
  athleteFieldsOf,
  draftsBudgetOf,
  inAthleteTransaction,
  SERVICE,
  type V1,
  withConnection,
} from './requests'

const announcing =
  (types: readonly MessageType[]) =>
  <N extends CommandName>(
    handle: CommandHandler<N, AthleteScope>
  ): CommandHandler<N, AthleteScope> =>
  async (athlete, payload, command) => {
    const outcome = await handle(athlete, payload, command)
    if (outcome.status === 'accepted')
      for (const type of types)
        await recordMessage(athlete, { type, payload: {} })
    return outcome
  }

const announcingPlanInputs = announcing(['season plan inputs changed'])

// A changed date, distance or Target changes the Goal Event's Forecast too; deleting one deletes its Forecasts with it.
const announcingGoalEvent = announcing([
  'season plan inputs changed',
  'update forecasts',
])

const HANDLERS = {
  ...syncCommands,
  ...planningCommands,
  ...athletesCommands,
  ...wellnessCommands,
  ...coachingCommands,
  // Training reads the Season Plan only through what planning gives it here.
  explainActivity: (athlete, payload) =>
    explainActivity(athlete, payload, (from, until) =>
      workoutsPlannedBetween(athlete, from, until)
    ),
  rateEffort: (athlete, payload) =>
    rateEffort(athlete, payload, (from, until) =>
      workoutsPlannedBetween(athlete, from, until)
    ),
  hideBests,
  // Planning reads the Exercise List and the Hevy Connection only through what providers gives it here.
  changeWorkoutExercises: (athlete, payload, { createdAt }) =>
    changeWorkoutExercisesAt(athlete, payload, createdAt, {
      listed: async (ids) =>
        (await listedExercisesOf(athlete, ids)).map(
          ({ id, title, type, primaryMuscleGroup, equipment }) => ({
            hevyTemplateId: id,
            title,
            type,
            primaryMuscleGroup,
            equipment,
          })
        ),
      hevyConnected: () => hevyInUse(athlete),
    }),
  // Drafts nothing itself: each mark is announced below, so one Draft follows once they settle.
  markExercise: (athlete, payload, { createdAt }) =>
    markExerciseAt(athlete, payload, createdAt, {
      listed: async (id) => {
        const [found] = await listedExercisesOf(athlete, [id])
        return found === undefined
          ? undefined
          : {
              hevyTemplateId: found.id,
              title: found.title,
              type: found.type,
              primaryMuscleGroup: found.primaryMuscleGroup,
              equipment: found.equipment,
            }
      },
      hevyConnected: () => hevyInUse(athlete),
    }),
  // "It hurt" is reported as pain is, so it leads to the same Proposal and drafts the Season Plan again.
  answerActivityQuestion: async (athlete, payload, command) =>
    answerActivityQuestion(athlete, payload, command, {
      workoutsPlanned: (from, until) =>
        workoutsPlannedBetween(athlete, from, until),
      reportPain: async (pain) => {
        await reportPain(athlete, pain, command)
        await recordMessage(athlete, {
          type: 'season plan inputs changed',
          payload: {},
        })
      },
      timeZone: await timeZoneOf(athlete),
    }),
  // Soreness that hurts is reported as pain is, as an Activity Question's "it hurt" is.
  recordCheckIn: async (athlete, payload, command) =>
    recordCheckIn(athlete, payload, command, {
      reportPain: async (pain) => {
        await reportPain(athlete, pain, command)
        await recordMessage(athlete, {
          type: 'season plan inputs changed',
          payload: {},
        })
      },
    }),
  seedTestSeason: async (athlete) =>
    (await seedTestSeason(
      athlete,
      await todayOf(athlete),
      await timeZoneOf(athlete)
    ))
      ? { status: 'accepted' }
      : {
          status: 'refused',
          reason: 'test season not seeded',
          message: 'You have a plan already, so no season was added.',
        },
  // Races the Goal Event as the watch would sync it, then asks matching for today, which works the Forecasts out and offers recovery.
  raceTestGoalEvent: async (athlete, { id, slower }) => {
    const planned = await planTestRace(athlete, id)
    if (planned.status === 'refused')
      return {
        status: 'refused',
        reason: 'test race not planned',
        message: planned.message,
      }
    // Matching again works the Forecasts out, which offers recovery again if a newer plan left the last offer behind.
    if (planned.status === 'raced already') {
      await recordMessage(athlete, {
        type: 'match activities',
        payload: { from: planned.today, until: planned.today },
      })
      return { status: 'accepted' }
    }
    const range = planned.onTheDay
    const seconds =
      range === null
        ? 50 * 60
        : slower === true
          ? Math.round(range.slowestSeconds * 1.06)
          : range.likelySeconds
    await recordActivities(athlete, [
      {
        // From the Goal Event's, so sending it again records the race once.
        id: uuidv5('race', id),
        sport: 'running',
        name: 'E2E race',
        startedAt: new Date(Date.now() - seconds * 1000 - 5 * 60_000),
        startedOn: planned.today,
        durationSeconds: seconds,
        distanceMeters: 10_000,
        averageHeartRate: null,
        averagePower: null,
        trainingLoad: Math.round(seconds / 40),
      },
    ])
    await recordMessage(athlete, {
      type: 'match activities',
      payload: { from: planned.today, until: planned.today },
    })
    return { status: 'accepted' }
  },
} satisfies Required<CommandHandlers<AthleteScope>>

/*
 * Every Command's handler, from the context that owns it; a Command in the
 * contract without one fails type-check. Those that change what the Training
 * Engine plans from announce it in their own transaction, and the jobs
 * Worker drafts the Season Plan again once the Athlete's changes settle,
 * and works out the Forecasts again after a Goal Event is added or changed.
 */
const COMMAND_HANDLERS = {
  ...HANDLERS,
  addGoalEvent: announcingGoalEvent(HANDLERS.addGoalEvent),
  changeGoalEvent: announcingGoalEvent(HANDLERS.changeGoalEvent),
  removeGoalEvent: announcingPlanInputs(HANDLERS.removeGoalEvent),
  setAvailability: announcingPlanInputs(HANDLERS.setAvailability),
  chooseSports: announcingPlanInputs(HANDLERS.chooseSports),
  addInterruption: announcingPlanInputs(HANDLERS.addInterruption),
  changeInterruption: announcingPlanInputs(HANDLERS.changeInterruption),
  endInterruption: announcingPlanInputs(HANDLERS.endInterruption),
  removeInterruption: announcingPlanInputs(HANDLERS.removeInterruption),
  reportPain: announcingPlanInputs(HANDLERS.reportPain),
  markExercise: announcingPlanInputs(HANDLERS.markExercise),
} satisfies Required<CommandHandlers<AthleteScope>>

/*
 * Each Draft the phone asks for runs the Training Engine and stores a whole
 * Season Plan that is never deleted, so a phone stuck in a loop is turned
 * away once the Athlete's budget of Drafts is spent.
 */
const withinDraftBudget =
  (
    spendDraft: () => Promise<boolean>,
    draft: CommandHandler<'draftSeasonPlan', AthleteScope>
  ): CommandHandler<'draftSeasonPlan', AthleteScope> =>
  async (athlete, payload, command) =>
    (await spendDraft())
      ? draft(athlete, payload, command)
      : refusedForNow(
          'too many drafts',
          'You asked for a new plan several times in a minute, so this one was not made. Wait a minute, then ask again.'
        )

// Only locally, for the tests: anyone signed in could fill a deployed outbox, or their plan, with them.
const LOCAL_ONLY: ReadonlySet<CommandName> = new Set([
  'noop',
  'draftTestProposal',
  'planTestWorkoutToday',
  'judgeTestWeek',
  'raceTestGoalEvent',
  'seedTestSeason',
])

/**
 * The handlers the API runs in an environment; a Command left out is refused
 * as unknown. spendDraft answers whether the Athlete may have another Draft.
 */
export const commandHandlersFor = (
  environment: string | undefined,
  spendDraft: () => Promise<boolean>,
  launch: LaunchSettings
): CommandHandlers<AthleteScope> => {
  const checked: Required<CommandHandlers<AthleteScope>> = refusedWithoutAccess(
    COMMAND_HANDLERS,
    launch
  )
  const handlers = {
    ...checked,
    draftSeasonPlan: withinDraftBudget(spendDraft, checked.draftSeasonPlan),
  }
  return environment === 'local'
    ? handlers
    : Object.fromEntries(
        Object.entries(handlers).filter(
          ([name]) => !LOCAL_ONLY.has(name as CommandName)
        )
      )
}

// The signed-in Athlete's Commands, in order, each in its own transaction, as @repo/contracts describes.
export const answerCommands = async (c: Context<V1>) => {
  const batch = CommandBatch.safeParse(await c.req.json().catch(() => null))
  if (!batch.success) return c.json({ error: 'invalid commands' }, 400)
  const { commands, sentAt } = batch.data
  // Only a name the contract lists, never whatever a request sent.
  const nameOf = (command: Command) =>
    Object.hasOwn(COMMAND_PAYLOADS, command.name) ? command.name : 'unknown'
  // One line per Command, since a request can succeed while one of its Commands fails.
  const answered = (
    command: Command,
    outcome: 'applied' | 'refused' | 'failed',
    reason?: string
  ) =>
    log({
      service: SERVICE,
      event: OBJECTIVE_EVENTS.commandAnswered,
      command: nameOf(command),
      outcome,
      ...(reason === undefined ? {} : { reason }),
      count: commands.length,
      ...athleteFieldsOf(c),
    })
  const answers = await withConnection(c, (connection) =>
    handleCommands({
      commands,
      sender: {
        phone: c.var.session.sessionId,
        sentAt: sentAt === undefined ? undefined : new Date(sentAt),
      },
      // The app asks for a Draft only with a tap, and never while one is on its way, so 3 a minute leaves room after a refusal.
      handlers: commandHandlersFor(
        c.env.ENVIRONMENT,
        draftsBudgetOf(c),
        launchSettingsOf(c.env)
      ),
      asAthlete: (work) => inAthleteTransaction(c, connection, work),
      onError: (error, command) => {
        answered(command, 'failed', errorIdentity(error))
        Sentry.captureException(error, {
          contexts: {
            [ROUTE_CONTEXT]: { pattern: `command ${nameOf(command)}` },
          },
        })
      },
    })
  )
  // Answers come in the order of the Commands, and stop at the first that failed.
  answers.forEach((answer, at) => {
    const command = commands[at]
    if (command === undefined) return
    if (answer.status === 'accepted') answered(command, 'applied')
    else answered(command, 'refused', answer.reason)
  })
  return c.json(CommandAnswers.parse({ answers }))
}
