import { CoachOutcome, errorIdentity } from '@repo/contracts'
import * as Sentry from '@sentry/cloudflare'
import {
  WorkerEntrypoint,
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from 'cloudflare:workers'

import type {
  EntitlementRefresh,
  RevenueCatEvent,
} from '@/domain/contexts/athletes'
import { sweepLostBatches } from '@/domain/contexts/coaching'
import {
  type Clearing,
  clearIntervalsCalendar,
  failStalledImports,
  type HevyWorkoutSaved,
  receiveHevyWebhook,
  receiveIntervalsWebhook,
  type WebhookEvent,
  type ImportEnd,
  importIntervalsHistory,
  giveUpKeptTokens,
  revokeKeptTokens,
  type BackgroundBudget,
  type IntervalsConnected,
  type RequestBudget,
} from '@/domain/contexts/providers'
import { connect, type JobsConnection } from '@/domain/db/connection'
import {
  eraseAthlete,
  ClaudeRefused,
  type Erasure as ErasureOutcome,
  forgetAccountHistory,
  forgetClosedTickets,
  forgetErasedUsers,
} from '@/domain/erasure'
import {
  fateOf,
  forgetHandled,
  type Handler,
  handleOnce,
  markDead,
  type MessageType,
  type QueuedMessage,
  relayWaiting,
  resendLost,
} from '@/domain/outbox'
import { launchSettingsOf } from '@/domain/platform/launch'
import { log } from '@/domain/platform/log'
import { ROUTE_CONTEXT, scrubEvent } from '@/domain/platform/sentry'
import {
  TEST_CLOCK_KEY,
  withRequestedClock,
} from '@/domain/platform/test-clock'
import { utcDayOf } from '@/domain/platform/time-zone'

import { beat } from './heartbeat'
import { importInstanceId } from './import-instance'
import { afterFailure, RetryLater, tryTwice } from './retry'
import { runOf } from './schedule'
import {
  askForMatching,
  askForDailyMatching,
  deliverMatchActivities,
} from './matching'
import {
  askForDailyForecasts,
  askForForecasts,
  deliverUpdateForecasts,
} from './forecasts'
import {
  askForEntitlements,
  deliverReadEntitlement,
  lookAtRevenueCat,
  receiveRevenueCatWebhook,
  refreshEntitlement,
} from './entitlements'
import { deliverMissedWorkout } from './missed-workouts'
import {
  ATHLETE_GONE,
  BatchesLeft,
  type CallUse,
  deliverPrepareProposal,
  deliverWriteWorkoutReview,
  type PrepareParams,
  preparingSteps,
} from './coach'
import { deliverSeasonPlanInputsChanged } from './season-plans'
import { askForThresholds, deliverSyncThresholds } from './thresholds'
import {
  askForCatchUps,
  deliverMeasureActivities,
  deliverCheckAccess,
  deliverCatchUp,
  deliverSyncActivity,
} from './activities'
import { askForDeliveries, deliverWorkoutsMessage } from './workouts'
import {
  askForHevyReads,
  deliverExerciseListRead,
  deliverHevyRead,
} from './hevy'
import { deliverWeekClosed } from './week-closed'
import { askForWellnessCatchUps, deliverSyncWellness } from './wellness'

export { IntervalsBudget } from './intervals-budget'

const SERVICE = 'jobs'
const DAY_MS = 24 * 60 * 60 * 1000
const KEEP_HANDLED_DAYS = 14
// Past the queue's retries, which back off for up to about a day, yet inside its 4-day retention.
const LOST_AFTER_DAYS = 2

// Deployed, HYPERDRIVE logs in as trainwise_jobs_worker; locally DATABASE_URL is the same login.
export type JobsEnv = Env & { readonly HYPERDRIVE?: Hyperdrive }

const withConnection = async <T>(
  env: JobsEnv,
  use: (connection: JobsConnection) => Promise<T>,
  // Called once a transaction that recorded a message commits.
  relayAfterCommit?: () => void
): Promise<T> => {
  const url = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL
  if (url === '') throw new Error('The jobs Worker has no database to reach.')
  const connection = await connect(url, {
    login: 'jobs',
    relay: relayAfterCommit,
  })
  try {
    return await use(connection)
  } finally {
    await connection.close()
  }
}

// The one IntervalsBudget every request to Intervals.icu from a job reserves its time with.
const intervalsBudget = (env: JobsEnv): RequestBudget => {
  const budget = env.INTERVALS_BUDGET.getByName('intervals')
  return {
    reserve: (longestWaitMs) => budget.reserve(longestWaitMs),
    pauseUntil: (at) => budget.pauseUntil(at),
  }
}

// The same budget's background lane, for measuring and wellness history, which nobody waits on.
const backgroundBudget = (env: JobsEnv): BackgroundBudget => {
  const budget = env.INTERVALS_BUDGET.getByName('intervals')
  return {
    reserve: (longestWaitMs) => budget.reserveBackground(longestWaitMs),
    roomInMs: (requests) => budget.backgroundRoomInMs(requests),
    pauseUntil: (at) => budget.pauseUntil(at),
  }
}

const claudeSettings = (env: JobsEnv) => ({
  url: env.CLAUDE_URL,
  gatewayToken: env.AI_GATEWAY_TOKEN,
})

/** What the HistoryImport Workflow is started with: IDs and a time, never a token. */
export interface ImportParams {
  readonly athleteId: string
  readonly connectedAt: string
}

// Named after the Connection, so a second delivery of the message finds the Import already started.
const startImport = async (
  env: JobsEnv,
  athleteId: string,
  payload: IntervalsConnected
): Promise<void> => {
  const id = importInstanceId(athleteId, new Date(payload.connectedAt))
  const params: ImportParams = { athleteId, connectedAt: payload.connectedAt }
  try {
    await env.HISTORY_IMPORT.create({ id, params })
  } catch (error) {
    await env.HISTORY_IMPORT.get(id).catch(() => {
      throw error
    })
  }
}

/** Names its message type as its code, so a log line and Sentry say which, without a message. */
class MessageFailed extends Error {
  // Hyphens for the spaces, such as `sync-activity`, since errorIdentity names no code with a space in it.
  readonly code: string

  constructor(name: string, type: string, cause?: unknown) {
    super(name, cause === undefined ? undefined : { cause })
    this.name = name
    this.code = type.replaceAll(' ', '-')
  }
}

/** Intervals.icu did not answer for as long as a token is kept, so it may still list TrainWise for someone erased. */
class RevocationGivenUp extends Error {
  override name = 'RevocationGivenUp'
}

/** A kept token does not open with PROVIDER_TOKEN_KEY; it stays until its time is up. */
class RevocationUnopenable extends Error {
  override name = 'RevocationUnopenable'
}

type Delivery = (
  connection: JobsConnection,
  message: QueuedMessage
) => Promise<{
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome?: string
}>

const handled =
  (handle: Handler): Delivery =>
  async (connection, message) => ({
    delivered: await handleOnce(connection, message, handle),
  })

const importSettings = (env: JobsEnv) => ({
  intervalsUrl: env.INTERVALS_URL,
  hevyUrl: env.HEVY_URL,
  hevyAuth: {
    authUrl: env.HEVY_AUTH_URL,
    clientId: env.HEVY_CLIENT_ID,
    clientSecret: env.HEVY_CLIENT_SECRET,
  },
  tokenKey: env.PROVIDER_TOKEN_KEY,
})

// Where erasing deletes the Athlete's PostHog person and events are sent; without a key, as locally, each skips its call.
const posthogSettings = (env: JobsEnv) => ({
  apiUrl: env.POSTHOG_API_URL,
  projectId: env.POSTHOG_PROJECT_ID,
  personalApiKey: env.POSTHOG_PERSONAL_API_KEY,
  captureUrl: env.POSTHOG_CAPTURE_URL,
  projectKey: env.POSTHOG_PROJECT_KEY,
})

const revenueCatSettings = (env: JobsEnv) => ({
  apiUrl: env.REVENUECAT_URL,
  projectId: env.REVENUECAT_PROJECT_ID,
  apiKey: env.REVENUECAT_API_KEY,
  productIds: {
    monthly: env.REVENUECAT_MONTHLY_PRODUCT_ID,
    yearly: env.REVENUECAT_YEARLY_PRODUCT_ID,
  },
})

/** What a retried erasure is reported as, by the service it waits on. */
const WAITING_ON = {
  PostHog: 'PostHogUnavailable',
  Anthropic: 'ClaudeBatchesRunning',
  RevenueCat: 'RevenueCatUnavailable',
} as const

// One per message type.
const deliveriesOf = (
  env: JobsEnv
): Readonly<Record<MessageType, Delivery>> => ({
  noop: handled(async () => {}),
  'intervals connected': handled((message) =>
    startImport(
      env,
      message.athleteId,
      message.payload as unknown as IntervalsConnected
    )
  ),
  'sync thresholds': (connection, message) =>
    deliverSyncThresholds(
      connection,
      importSettings(env),
      intervalsBudget(env),
      message
    ),
  'season plan inputs changed': (connection, message) =>
    deliverSeasonPlanInputsChanged(connection, message, launchSettingsOf(env)),
  'sync activity': (connection, message) =>
    deliverSyncActivity(
      connection,
      importSettings(env),
      intervalsBudget(env),
      message
    ),
  'catch up activities': (connection, message) =>
    deliverCatchUp(
      connection,
      importSettings(env),
      intervalsBudget(env),
      message
    ),
  'check intervals access': (connection, message) =>
    deliverCheckAccess(
      connection,
      importSettings(env),
      intervalsBudget(env),
      message
    ),
  'deliver workouts': (connection, message) =>
    deliverWorkoutsMessage(
      connection,
      importSettings(env),
      intervalsBudget(env),
      message
    ),
  'match activities': (connection, message) =>
    deliverMatchActivities(connection, message, launchSettingsOf(env)),
  'sync hevy workouts': (connection, message) =>
    deliverHevyRead(connection, importSettings(env), message),
  'sync hevy exercises': (connection, message) =>
    deliverExerciseListRead(connection, importSettings(env), message),
  'measure activities': (connection, message) =>
    deliverMeasureActivities(
      connection,
      importSettings(env),
      backgroundBudget(env),
      message
    ),
  'sync wellness': (connection, message) =>
    deliverSyncWellness(
      connection,
      importSettings(env),
      { waitedOn: intervalsBudget(env), background: backgroundBudget(env) },
      message,
      launchSettingsOf(env)
    ),
  'workout missed': (connection, message) =>
    deliverMissedWorkout(connection, message, launchSettingsOf(env)),
  'workout no longer missed': (connection, message) =>
    deliverMissedWorkout(connection, message, launchSettingsOf(env)),
  'answer missed workouts': (connection, message) =>
    deliverMissedWorkout(connection, message, launchSettingsOf(env)),
  'update forecasts': (connection, message) =>
    deliverUpdateForecasts(connection, message, launchSettingsOf(env)),
  'prepare proposal': (connection, message) =>
    deliverPrepareProposal(connection, env.PREPARE_PROPOSAL, message),
  'write workout review': (connection, message) =>
    deliverWriteWorkoutReview(
      connection,
      claudeSettings(env),
      launchSettingsOf(env),
      message
    ),
  'week closed': (connection, message) =>
    deliverWeekClosed(connection, posthogSettings(env), message),
  'read entitlement': (connection, message) =>
    deliverReadEntitlement(
      connection,
      revenueCatSettings(env),
      message,
      launchSettingsOf(env)
    ),
  // Erasing deletes this message with the Athlete's other rows, and done twice changes nothing, so it needs no handled record.
  'erase account': async (connection, message) => {
    const { userId } = message.payload
    if (typeof userId !== 'string')
      throw new MessageFailed('InvalidPayload', message.type)
    const erasure = await eraseAthlete(
      connection,
      { athleteId: message.athleteId, userId },
      importSettings(env),
      intervalsBudget(env),
      posthogSettings(env),
      claudeSettings(env),
      revenueCatSettings(env),
      // Clerk has deleted the User by now, and their addresses with them.
      []
    )
    if (erasure.outcome === 'unavailable' && erasure.refused !== undefined)
      Sentry.captureException(new ClaudeRefused(erasure.refused), {
        contexts: { [ROUTE_CONTEXT]: { pattern: 'erase account' } },
      })
    if (erasure.outcome === 'unavailable')
      throw new RetryLater(
        WAITING_ON[erasure.waitingOn],
        erasure.retryAfterSeconds
      )
    return { delivered: 'handled', outcome: erasure.outcome }
  },
})

const deliveryOf = (env: JobsEnv, type: string): Delivery | undefined => {
  const deliveries = deliveriesOf(env)
  return Object.hasOwn(deliveries, type)
    ? deliveries[type as MessageType]
    : undefined
}

const deliver = async (
  env: JobsEnv,
  batch: MessageBatch<QueuedMessage>
): Promise<void> => {
  let recorded = false
  await withConnection(
    env,
    async (connection) => {
      for (const message of batch.messages) {
        const { id, type } = message.body
        try {
          const deliverIt = deliveryOf(env, type)
          if (deliverIt === undefined)
            throw new MessageFailed('UnknownMessageType', type)
          // Locally a test may have asked for another weekday; deployed, what the message carries is ignored.
          const { delivered, outcome } = await withRequestedClock(
            env.ENVIRONMENT,
            message.body.payload[TEST_CLOCK_KEY],
            () => deliverIt(connection, message.body)
          )
          log({
            service: SERVICE,
            event:
              outcome === undefined
                ? `message ${delivered}`
                : `message ${delivered}, ${outcome}`,
            messageId: id,
            messageType: type,
          })
          message.ack()
        } catch (error) {
          // A passing failure, such as a rate limit, waits as asked and alerts only once the queue gives up.
          log({
            service: SERVICE,
            event:
              error instanceof RetryLater
                ? 'message delayed'
                : 'message failed',
            messageId: id,
            messageType: type,
            reason: errorIdentity(error),
          })
          const next = afterFailure(error, message.attempts)
          if (next.then === 'retry')
            message.retry({
              delaySeconds: Math.min(
                next.delaySeconds,
                Number(env.RETRY_DELAY_CAP_SECONDS)
              ),
            })
          else {
            await setAside(connection, message.body, error)
            message.ack()
          }
        }
      }
    },
    () => {
      recorded = true
    }
  )
  // A message a handler recorded, such as changed Thresholds, otherwise waits for the hourly relay.
  if (recorded)
    await relay(env, 'after a message').catch((error: unknown) => {
      log({
        service: SERVICE,
        event: 'relay after a message failed',
        reason: errorIdentity(error),
      })
    })
}

// Each step of the hourly run logs and reports its own failures, so one never hides another's.
const stepFailed = (event: string, pattern: string) => (error: unknown) => {
  log({ service: SERVICE, event, reason: errorIdentity(error) })
  Sentry.captureException(error, {
    contexts: { [ROUTE_CONTEXT]: { pattern } },
  })
}

// Each on its own, so a failure here never holds back the hourly relay, the other ask, or one Athlete another's.
const askDailyAlone = async (
  env: JobsEnv,
  what: 'matching' | 'forecasts',
  ask: (
    connection: JobsConnection,
    failed: (error: unknown) => void
  ) => Promise<number>
) => {
  const failed = stepFailed(`daily ${what} not asked`, `hourly ${what}`)
  try {
    const asked = await withConnection(env, (connection) =>
      ask(connection, failed)
    )
    log({ service: SERVICE, event: `${what} asked for`, count: asked })
    if (asked > 0) await relay(env, `hourly ${what}`)
  } catch (error) {
    failed(error)
  }
}

// Its last failure, when the jobs Worker saw it, is the cause, so the log line and Sentry say why it died.
const setAside = async (
  connection: JobsConnection,
  { id, type }: QueuedMessage,
  lastFailure?: unknown
): Promise<void> => {
  await markDead(connection, id)
  const dead = new MessageFailed('MessageDeadLettered', type, lastFailure)
  log({
    service: SERVICE,
    event: 'message dead',
    messageId: id,
    messageType: type,
    reason: errorIdentity(dead),
  })
  Sentry.captureException(dead, {
    contexts: { [ROUTE_CONTEXT]: { pattern: 'dead letters' } },
  })
}

const deadLetters = async (
  env: JobsEnv,
  batch: MessageBatch<QueuedMessage>
): Promise<void> => {
  await withConnection(env, async (connection) => {
    for (const message of batch.messages) {
      await setAside(connection, message.body)
      message.ack()
    }
  })
}

// A turn the Coach takes on its own, which may take minutes.
const isCoaching = (message: QueuedMessage) =>
  message.type === 'prepare proposal' || message.type === 'write workout review'

// Waits on the background lane, which could hold a consumer for seconds, so it never shares one with work an Athlete waits on.
const isBackground = (message: QueuedMessage) =>
  message.type === 'measure activities' ||
  (message.type === 'sync wellness' && message.payload.background === true)

const relay = async (env: JobsEnv, by: string): Promise<number> => {
  const relayed = await withConnection(env, (connection) =>
    relayWaiting(connection, async (messages) => {
      const sent = messages.map((body) => ({
        body,
        contentType: 'json' as const,
        // Waits, so a burst of changes settles before the last one drafts the Season Plan.
        ...(body.type === 'season plan inputs changed'
          ? { delaySeconds: Number(env.SEASON_PLAN_DRAFT_DELAY_SECONDS) }
          : {}),
      }))
      // A queue of its own, so a message an Athlete waits on never queues behind measuring or wellness history.
      const measuring = sent.filter(({ body }) => isBackground(body))
      // And the Coach's, one at a time, since a turn may take minutes.
      const coaching = sent.filter(({ body }) => isCoaching(body))
      const waitedOn = sent.filter(
        ({ body }) => !isBackground(body) && !isCoaching(body)
      )
      if (waitedOn.length > 0) await env.MESSAGES.sendBatch(waitedOn)
      if (measuring.length > 0) await env.MEASURING.sendBatch(measuring)
      if (coaching.length > 0) await env.COACHING.sendBatch(coaching)
    })
  )
  log({ service: SERVICE, event: `messages relayed ${by}`, count: relayed })
  return relayed
}

const handler = {
  // For the local environment's readiness check and tests; deployed, the Worker has no URL.
  fetch: async (request, env) => {
    const { pathname } = new URL(request.url)
    // Only locally, for the tests, which wait on an Import to end before asserting what it did not do.
    const [, athleteId, connectedAt] =
      /^\/imports\/([\w-]+)\/(\d+)$/.exec(pathname) ?? []
    if (
      athleteId !== undefined &&
      connectedAt !== undefined &&
      env.ENVIRONMENT === 'local'
    ) {
      const id = importInstanceId(athleteId, new Date(Number(connectedAt)))
      const instance = await env.HISTORY_IMPORT.get(id).catch(() => undefined)
      if (instance === undefined)
        return Response.json({ status: 'not started' }, { status: 404 })
      return Response.json(await instance.status())
    }
    if (pathname !== '/health') return new Response(null, { status: 404 })
    await withConnection(env, (connection) => connection.ping())
    return Response.json({ status: 'ok' })
  },

  scheduled: async (controller, env) => {
    const run = runOf(controller.cron)
    if (run === undefined)
      throw new Error('A Cron Trigger has no run in schedule.ts.')
    if (run === 'relay') {
      /*
       * The hour's first query usually wakes Neon's compute, which sleeps after
       * 5 idle minutes. Hyperdrive gives up on reaching it after 15 seconds,
       * which a slow wake passes. That the second try finds the compute awake
       * is reasoning from production's timings, where the slowest wake that
       * worked took 13 seconds, not a measurement of Neon itself.
       */
      const relayFailure = await tryTwice(
        () => relay(env, 'hourly'),
        (error) => {
          log({
            service: SERVICE,
            event: 'hourly relay failed, trying again',
            reason: errorIdentity(error),
          })
          Sentry.captureException(error, {
            level: 'warning',
            contexts: { [ROUTE_CONTEXT]: { pattern: 'hourly relay' } },
          })
        }
      ).then(
        () => undefined,
        (error: unknown) => ({ error })
      )
      const at = new Date(controller.scheduledTime)
      // Each step below has its own connection and reports its own failure, so none costs the hour another, such as the 04:00 asks, made in this hour alone.
      await withConnection(env, (connection) =>
        failStalledImports(connection, at)
      ).then(
        (count) =>
          log({ service: SERVICE, event: 'stalled imports failed', count }),
        stepFailed('failing stalled imports failed', 'stalled imports')
      )
      await askDailyAlone(env, 'matching', (connection, matchingFailed) =>
        askForDailyMatching(connection, at, matchingFailed)
      )
      // After matching, which asks for the Forecasts of an Athlete with a plan.
      await askDailyAlone(env, 'forecasts', (connection, forecastsFailed) =>
        askForDailyForecasts(connection, at, forecastsFailed)
      )
      // After the 04:00 asks, which a slow Anthropic never delays; its own failure is only reported, since a batch it missed is still there an hour later.
      await withConnection(env, (connection) =>
        sweepLostBatches(connection, claudeSettings(env))
      ).then(
        (count) => log({ service: SERVICE, event: 'lost sends swept', count }),
        stepFailed('sweeping lost sends failed', 'lost sends')
      )
      const keptTokensFailed = stepFailed('kept tokens failed', 'kept tokens')
      // On its own, so a token's time is up whatever revoking it answers.
      await withConnection(env, giveUpKeptTokens).then((count) => {
        if (count > 0) keptTokensFailed(new RevocationGivenUp())
      }, keptTokensFailed)
      await withConnection(env, (connection) =>
        revokeKeptTokens(
          connection,
          importSettings(env),
          intervalsBudget(env),
          at
        )
      ).then(({ ended, left, unopenable }) => {
        log({ service: SERVICE, event: 'kept tokens ended', count: ended })
        log({ service: SERVICE, event: 'kept tokens left', count: left })
        if (unopenable > 0) keptTokensFailed(new RevocationUnopenable())
      }, keptTokensFailed)
      // Last, so the run still fails where Cloudflare and Sentry show it.
      if (relayFailure !== undefined) throw relayFailure.error
      // Only once the run completed, so a failed or missing run goes quiet at Better Stack.
      await beat(env.HOURLY_HEARTBEAT_URL, 'hourly')
      return
    }
    // One instance a night, so a repeated trigger cannot start a second.
    const id = `nightly-${utcDayOf(controller.scheduledTime)}`
    try {
      await env.NIGHTLY_RUN.create({ id })
    } catch (error) {
      await env.NIGHTLY_RUN.get(id).catch(() => {
        throw error
      })
      log({ service: SERVICE, event: 'nightly run already started' })
    }
  },

  queue: async (batch, env) => {
    if (batch.queue === env.DEAD_LETTER_QUEUE) await deadLetters(env, batch)
    else await deliver(env, batch)
  },
} satisfies ExportedHandler<JobsEnv, QueuedMessage>

const sentryOptions = (env: JobsEnv) => ({
  // Empty locally, so nothing local reaches Sentry unless a test gives it a stand-in.
  dsn: env.SENTRY_DSN,
  environment: env.ENVIRONMENT,
  beforeSend: (event: Sentry.ErrorEvent, hint: Sentry.EventHint) =>
    scrubEvent(event, hint.originalException),
})

export default Sentry.withSentry(sentryOptions, handler)

// As long as an operator is left looking at a button; most jobs take a second or two.
const OPERATOR_WAITS_MS = 10_000
const FATE_EVERY_MS = 250

// The API's and the console API's service binding; a failure is the caller's to report.
export class Relay extends WorkerEntrypoint<JobsEnv> {
  async relay(): Promise<number> {
    return relay(this.env, 'on request')
  }

  /** Relays, then waits a few seconds for one message, which goes on by itself when it takes longer. */
  async relayAndWait(
    messageId: string
  ): Promise<'waiting' | 'handled' | 'dead'> {
    await relay(this.env, 'on request')
    const until = Date.now() + OPERATOR_WAITS_MS
    return withConnection(this.env, async (connection) => {
      for (;;) {
        const fate = await fateOf(connection, messageId)
        if (fate !== 'waiting' || Date.now() >= until) return fate
        await scheduler.wait(FATE_EVERY_MS)
      }
    })
  }
}

/** Relays what was just recorded at once, without the caller waiting for it; the hourly relay makes up for one that fails. */
const nudgeRelay = (env: JobsEnv, ctx: ExecutionContext, by: string) =>
  ctx.waitUntil(
    relay(env, by).catch((error: unknown) => {
      log({
        service: SERVICE,
        event: 'relay nudge failed',
        reason: errorIdentity(error),
      })
    })
  )

/*
 * The API's service binding for Intervals.icu's webhooks, and for Hevy's and
 * RevenueCat's, each of which the API has already checked came from them.
 * Only this Worker's login can find every Athlete a webhook is about, so the
 * API hands the events on, and answers once they are recorded; the fetching
 * waits in the queue.
 */
export class IntervalsWebhooks extends WorkerEntrypoint<JobsEnv> {
  async receive(events: readonly WebhookEvent[]): Promise<number> {
    const recorded = await withConnection(this.env, (connection) =>
      receiveIntervalsWebhook(connection, events)
    )
    log({
      service: SERVICE,
      event: 'webhook received',
      count: recorded,
      // Capped, since the type is whatever Intervals.icu sent.
      eventTypes: [...new Set(events.map(({ type }) => type))]
        .join(',')
        .slice(0, 200),
    })
    if (recorded > 0) this.nudge()
    return recorded
  }

  /** Hevy's webhook for a saved workout, which the API has already checked Hevy signed. */
  async receiveHevy(saved: HevyWorkoutSaved): Promise<number> {
    const recorded = await withConnection(this.env, (connection) =>
      receiveHevyWebhook(connection, saved)
    )
    log({ service: SERVICE, event: 'hevy webhook received', count: recorded })
    if (recorded > 0) this.nudge()
    return recorded
  }

  /** RevenueCat's webhook, which the API has already checked RevenueCat signed. */
  async receiveRevenueCat(event: RevenueCatEvent): Promise<number> {
    const recorded = await withConnection(this.env, (connection) =>
      receiveRevenueCatWebhook(connection, event)
    )
    log({
      service: SERVICE,
      event: 'revenuecat webhook received',
      count: recorded,
    })
    if (recorded > 0) this.nudge()
    return recorded
  }

  private nudge() {
    nudgeRelay(this.env, this.ctx, 'on webhook')
  }
}

// The API's service binding for erasing an account; the API has checked the session and that the Athlete is real.
export class Erasure extends WorkerEntrypoint<JobsEnv> {
  async erase(
    athleteId: string,
    userId: string,
    addresses: readonly string[] = []
  ): Promise<ErasureOutcome> {
    const erasure = await withConnection(this.env, (connection) =>
      eraseAthlete(
        connection,
        { athleteId, userId },
        importSettings(this.env),
        intervalsBudget(this.env),
        posthogSettings(this.env),
        claudeSettings(this.env),
        revenueCatSettings(this.env),
        addresses
      )
    )
    log({ service: SERVICE, event: `erasure ${erasure.outcome}` })
    return erasure
  }
}

// The API's service binding for a disconnect, which deletes TrainWise's events still to come before the token goes.
export class IntervalsCalendar extends WorkerEntrypoint<JobsEnv> {
  async clear(athleteId: string): Promise<Clearing> {
    const clearing = await withConnection(this.env, (connection) =>
      clearIntervalsCalendar(
        connection,
        athleteId,
        importSettings(this.env),
        intervalsBudget(this.env)
      )
    )
    log({ service: SERVICE, event: `calendar ${clearing.outcome}` })
    return clearing
  }
}

// The API's service binding for a purchase just made, since only this Worker's login may store an Entitlement.
export class Entitlements extends WorkerEntrypoint<JobsEnv> {
  async refresh(athleteId: string): Promise<EntitlementRefresh> {
    const refresh = await withConnection(this.env, (connection) =>
      refreshEntitlement(
        connection,
        revenueCatSettings(this.env),
        athleteId,
        launchSettingsOf(this.env)
      )
    )
    log({ service: SERVICE, event: `entitlement ${refresh.outcome}` })
    // Access may have started, which has the Season Plan drafted again.
    if (refresh.outcome === 'read') nudgeRelay(this.env, this.ctx, 'on refresh')
    return refresh
  }
}

// The console API's service binding. It has no other method, so the console cannot store what it sees.
export class RevenueCatLook extends WorkerEntrypoint<JobsEnv> {
  async read(athleteId: string): ReturnType<typeof lookAtRevenueCat> {
    const answer = await lookAtRevenueCat(
      revenueCatSettings(this.env),
      athleteId
    )
    log({ service: SERVICE, event: `revenuecat look ${answer.outcome}` })
    return answer
  }
}

/** What runs once a night, each step retried on its own. */
class NightlyRunSteps extends WorkflowEntrypoint<JobsEnv> {
  override async run(event: WorkflowEvent<unknown>, step: WorkflowStep) {
    const now = event.timestamp.getTime()
    const forgotten = await step.do('forget handled messages', () =>
      withConnection(this.env, (connection) =>
        forgetHandled(connection, new Date(now - KEEP_HANDLED_DAYS * DAY_MS))
      )
    )
    log({
      service: SERVICE,
      event: 'handled messages forgotten',
      count: forgotten.messages,
    })
    log({
      service: SERVICE,
      event: 'handled records forgotten',
      count: forgotten.handled,
    })
    const erased = await step.do('forget erased users', () =>
      withConnection(this.env, forgetErasedUsers)
    )
    log({ service: SERVICE, event: 'erased users forgotten', count: erased })
    const history = await step.do('forget old account history', () =>
      withConnection(this.env, forgetAccountHistory)
    )
    log({
      service: SERVICE,
      event: 'account history forgotten',
      count: history,
    })
    const tickets = await step.do('forget closed tickets', () =>
      withConnection(this.env, forgetClosedTickets)
    )
    log({ service: SERVICE, event: 'closed tickets forgotten', count: tickets })
    const lost = await step.do('send lost messages again', async () => {
      const types = await withConnection(this.env, (connection) =>
        resendLost(connection, new Date(now - LOST_AFTER_DAYS * DAY_MS))
      )
      for (const type of new Set(types))
        Sentry.captureException(new MessageFailed('MessageLost', type), {
          contexts: { [ROUTE_CONTEXT]: { pattern: 'nightly run' } },
        })
      return types.length
    })
    log({ service: SERVICE, event: 'lost messages sent again', count: lost })
    const day = utcDayOf(event.timestamp)
    const asked = await step.do('ask for every Sync of Thresholds', () =>
      withConnection(this.env, (connection) =>
        askForThresholds(connection, day)
      )
    )
    log({ service: SERVICE, event: 'thresholds asked for', count: asked })
    const caughtUp = await step.do('ask for every catch-up of Activities', () =>
      withConnection(this.env, (connection) => askForCatchUps(connection, day))
    )
    log({ service: SERVICE, event: 'catch-ups asked for', count: caughtUp })
    const wellness = await step.do('ask for every catch-up of wellness', () =>
      withConnection(this.env, (connection) =>
        askForWellnessCatchUps(connection, day)
      )
    )
    log({ service: SERVICE, event: 'wellness asked for', count: wellness })
    const deliveries = await step.do('ask for every Delivery of Workouts', () =>
      withConnection(this.env, (connection) =>
        askForDeliveries(connection, day)
      )
    )
    log({ service: SERVICE, event: 'deliveries asked for', count: deliveries })
    const hevyReads = await step.do('ask for every read of Hevy workouts', () =>
      withConnection(this.env, (connection) => askForHevyReads(connection, day))
    )
    log({ service: SERVICE, event: 'hevy reads asked for', count: hevyReads })
    const matching = await step.do('ask for every match of Activities', () =>
      withConnection(this.env, (connection) => askForMatching(connection, day))
    )
    log({ service: SERVICE, event: 'matching asked for', count: matching })
    const forecasts = await step.do('ask for every Forecast', () =>
      withConnection(this.env, (connection) => askForForecasts(connection, day))
    )
    log({ service: SERVICE, event: 'forecasts asked for', count: forecasts })
    const entitlements = await step.do('ask for every read of access', () =>
      withConnection(this.env, (connection) =>
        askForEntitlements(connection, event.timestamp, day)
      )
    )
    log({
      service: SERVICE,
      event: 'entitlements asked for',
      count: entitlements,
    })
    // Without it they would wait for the hourly relay.
    if (
      asked +
        caughtUp +
        wellness +
        deliveries +
        hevyReads +
        matching +
        forecasts +
        entitlements >
      0
    )
      await step.do('relay the Syncs asked for', () =>
        relay(this.env, 'nightly')
      )
    // Last, so a step that failed for good never reaches it, and Better Stack's heartbeat goes quiet.
    await step.do('tell Better Stack the run completed', () =>
      beat(this.env.NIGHTLY_HEARTBEAT_URL, 'nightly')
    )
  }
}

export const NightlyRun = Sentry.instrumentWorkflowWithSentry(
  sentryOptions,
  NightlyRunSteps
)

const PAGE_STEP = {
  retries: { limit: 8, delay: '15 seconds', backoff: 'exponential' },
  timeout: '2 minutes',
} as const

/** Brings in an Athlete's history from Intervals.icu once they connect, one page per step. */
class HistoryImportSteps extends WorkflowEntrypoint<JobsEnv, ImportParams> {
  override async run(event: WorkflowEvent<ImportParams>, step: WorkflowStep) {
    const end: ImportEnd = await importIntervalsHistory(
      {
        withConnection: (use) => withConnection(this.env, use),
        athleteId: event.payload.athleteId,
        connectedAt: new Date(event.payload.connectedAt),
        steps: {
          // Each step's result is plain data, which is all a Workflow can keep.
          do: (name, work) => step.do(name, PAGE_STEP, work as never) as never,
          sleep: (name, ms) => step.sleep(name, ms),
        },
        budget: intervalsBudget(this.env),
      },
      importSettings(this.env)
    )
    log({ service: SERVICE, event: `import ${end}` })
    // Each page stored asked for its Activities to be matched, which would otherwise wait for the hourly relay.
    await step.do('relay the matching asked for', () =>
      relay(this.env, 'after an import')
    )
  }
}

export const HistoryImport = Sentry.instrumentWorkflowWithSentry(
  sentryOptions,
  HistoryImportSteps
)

// Doubling from the first wait, up to 30 times it: most batches end within the hour, and one may take up to a day.
const waitOf = (firstMs: number, check: number) =>
  Math.min(firstMs * 2 ** (check - 1), firstMs * 30)

// Checks for a turn's batches to be deleted once it ended, a cancelled one ending within moments; past them, deleting the account deletes what is left.
const MOST_CLEARS = 8

// Ending a turn and deleting its batches ride out about 17 hours of the database or Anthropic being down, since nothing after the Workflow does either.
const CLEANUP_STEP = {
  retries: { limit: 10, delay: '1 minute', backoff: 'exponential' },
} as const

// Running a tool may draft a Proposal, so a step that broke part-way is never run again; the turn ends failed instead.
const ANSWER_STEP = { retries: { limit: 0, delay: 0 } } as const

/**
 * Runs one turn the Coach prepares on its own through the Message Batches
 * API, as coaching/README.md describes under When the Coach acts on its
 * own: each call to the model is sent as a batch, waited on with sleeps,
 * which cost no CPU, read, and its tools answered, until the Coach answers,
 * then its batches deleted at Anthropic. Each step returns IDs and counts
 * only, never what was said.
 */
class PrepareProposalSteps extends WorkflowEntrypoint<JobsEnv, PrepareParams> {
  override async run(event: WorkflowEvent<PrepareParams>, step: WorkflowStep) {
    const steps = preparingSteps(
      (use) => withConnection(this.env, use),
      claudeSettings(this.env),
      launchSettingsOf(this.env),
      event.payload
    )
    const firstMs = Number(this.env.BATCH_POLL_MS)
    let used: CallUse = {
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      micros: 0,
      effort: 'low',
    }
    let outcome = 'failed'
    try {
      outcome = await step.do('start', () => steps.start(event.timestamp))
      for (let call = 1, attempt = 1; outcome === 'open';) {
        const at = `call ${call}, try ${attempt}`
        const sent = await step.do(`send ${at}`, () =>
          steps.send({ call, attempt })
        )
        if (sent === ATHLETE_GONE || 'outcome' in sent) {
          outcome = sent === ATHLETE_GONE ? sent : sent.outcome
          break
        }
        for (let check = 1; ; check += 1) {
          await step.sleep(`wait on ${at}, ${check}`, waitOf(firstMs, check))
          if (
            await step.do(`check ${at}, ${check}`, () =>
              steps.ended(sent.batchId)
            )
          )
            break
        }
        const read = await step.do(`read ${at}`, () =>
          steps.read({ call, attempt, batchId: sent.batchId })
        )
        if (read === ATHLETE_GONE) {
          outcome = read
          break
        }
        const { next, use } = read
        if (use !== undefined)
          used = {
            calls: used.calls + use.calls,
            inputTokens: used.inputTokens + use.inputTokens,
            outputTokens: used.outputTokens + use.outputTokens,
            cacheReadTokens: used.cacheReadTokens + use.cacheReadTokens,
            cacheWriteTokens: used.cacheWriteTokens + use.cacheWriteTokens,
            micros: used.micros + use.micros,
            effort: use.effort === 'high' ? 'high' : used.effort,
          }
        if (next === 'again') {
          attempt += 1
          continue
        }
        if (next !== 'tools') {
          outcome = next
          break
        }
        const answered = await step.do(`answer call ${call}`, ANSWER_STEP, () =>
          steps.answer()
        )
        if (answered !== 'next') outcome = answered
        call += 1
        attempt = 1
      }
    } catch (error) {
      steps.failed(error)
      outcome = 'failed'
      // Deleting the turn's batches below runs whatever this does.
      try {
        outcome = await step.do('abandon', CLEANUP_STEP, () => steps.abandon())
      } catch (abandoning) {
        steps.failed(abandoning)
      }
    }
    if (outcome !== ATHLETE_GONE)
      try {
        for (let check = 1; ; check += 1) {
          if (
            await step.do(`clear ${check}`, CLEANUP_STEP, () => steps.clear())
          )
            break
          if (check === MOST_CLEARS) {
            steps.failed(new BatchesLeft())
            break
          }
          await step.sleep(`wait to clear, ${check}`, waitOf(firstMs, check))
        }
      } catch (error) {
        steps.failed(error)
      }
    // Ended for a reason of TrainWise's, such as its Insight dismissed, the turn itself is kept `failed`.
    const settled = CoachOutcome.catch('failed').parse(outcome)
    if (used.calls > 0 && outcome !== ATHLETE_GONE)
      steps.used({
        ...used,
        outcome: settled,
        ms: Date.now() - event.timestamp.getTime(),
      })
    log({ service: SERVICE, event: `prepared proposal ${outcome}` })
  }
}

export const PrepareProposal = Sentry.instrumentWorkflowWithSentry(
  sentryOptions,
  PrepareProposalSteps
)
