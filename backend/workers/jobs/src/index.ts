import * as Sentry from '@sentry/cloudflare'
import {
  WorkerEntrypoint,
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from 'cloudflare:workers'

import {
  failStalledImports,
  type ImportEnd,
  importIntervalsHistory,
  type IntervalsConnected,
} from '@/domain/contexts/providers'
import { connect, type JobsConnection } from '@/domain/db/connection'
import {
  forgetHandled,
  type Handler,
  handleOnce,
  markDead,
  type MessageType,
  type QueuedMessage,
  relayWaiting,
  resendLost,
} from '@/domain/outbox'
import { errorIdentity, log } from '@/domain/platform/log'
import { ROUTE_CONTEXT, scrubEvent } from '@/domain/platform/sentry'

import { importInstanceId } from './import-instance'
import { runOf } from './schedule'

export { IntervalsBudget } from './intervals-budget'

const SERVICE = 'jobs'
const DAY_MS = 24 * 60 * 60 * 1000
const KEEP_HANDLED_DAYS = 14
// Well past 4 attempts with no delay, yet inside the queue's 4-day retention.
const LOST_AFTER_DAYS = 1

// Deployed, HYPERDRIVE logs in as trainwise_jobs_worker; locally DATABASE_URL is the same login.
export type JobsEnv = Env & { readonly HYPERDRIVE?: Hyperdrive }

const withConnection = async <T>(
  env: JobsEnv,
  use: (connection: JobsConnection) => Promise<T>
): Promise<T> => {
  const url = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL
  if (url === '') throw new Error('The jobs Worker has no database to reach.')
  const connection = await connect(url, { login: 'jobs' })
  try {
    return await use(connection)
  } finally {
    await connection.close()
  }
}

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

// One per message type; #16 adds the Sync's.
const handlersFor = (env: JobsEnv): Readonly<Record<MessageType, Handler>> => ({
  noop: async () => {},
  'intervals connected': (message) =>
    startImport(
      env,
      message.athleteId,
      message.payload as unknown as IntervalsConnected
    ),
})

const handlerOf = (env: JobsEnv, type: string): Handler | undefined => {
  const handlers = handlersFor(env)
  return Object.hasOwn(handlers, type)
    ? handlers[type as MessageType]
    : undefined
}

/** Names its message type as its code, so a log line and Sentry say which, without a message. */
class MessageFailed extends Error {
  readonly code: string

  constructor(name: string, type: string) {
    super(name)
    this.name = name
    this.code = type
  }
}

const deliver = async (
  env: JobsEnv,
  batch: MessageBatch<QueuedMessage>
): Promise<void> => {
  await withConnection(env, async (connection) => {
    for (const message of batch.messages) {
      const { id, type } = message.body
      try {
        const handle = handlerOf(env, type)
        if (handle === undefined)
          throw new MessageFailed('UnknownMessageType', type)
        const outcome = await handleOnce(connection, message.body, handle)
        log({
          service: SERVICE,
          event: `message ${outcome}`,
          messageId: id,
          messageType: type,
        })
        message.ack()
      } catch (error) {
        // Retried until max_retries, then moved to the dead-letter queue, which alerts.
        log({
          service: SERVICE,
          event: 'message failed',
          messageId: id,
          messageType: type,
          reason: errorIdentity(error),
        })
        message.retry()
      }
    }
  })
}

const deadLetters = async (
  env: JobsEnv,
  batch: MessageBatch<QueuedMessage>
): Promise<void> => {
  await withConnection(env, async (connection) => {
    for (const message of batch.messages) {
      const { id, type } = message.body
      await markDead(connection, id)
      log({
        service: SERVICE,
        event: 'message dead',
        messageId: id,
        messageType: type,
      })
      Sentry.captureException(new MessageFailed('MessageDeadLettered', type), {
        contexts: { [ROUTE_CONTEXT]: { pattern: 'dead letters' } },
      })
      message.ack()
    }
  })
}

const relay = async (env: JobsEnv, by: string): Promise<number> => {
  const relayed = await withConnection(env, (connection) =>
    relayWaiting(connection, async (messages) => {
      await env.MESSAGES.sendBatch(
        messages.map((body) => ({ body, contentType: 'json' }))
      )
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
      await relay(env, 'hourly')
      const failed = await withConnection(env, (connection) =>
        failStalledImports(connection, new Date(controller.scheduledTime))
      )
      log({ service: SERVICE, event: 'stalled imports failed', count: failed })
      return
    }
    // One instance a night, so a repeated trigger cannot start a second.
    const id = `nightly-${new Date(controller.scheduledTime).toISOString().slice(0, 10)}`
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

// The API's service binding; a failure is the caller's to report.
export class Relay extends WorkerEntrypoint<JobsEnv> {
  async relay(): Promise<number> {
    return relay(this.env, 'on request')
  }
}

/** What runs once a night, each step retried on its own; #16 adds the nightly Sync. */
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
    const budget = this.env.INTERVALS_BUDGET.getByName('intervals')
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
        budget: {
          reserve: () => budget.reserve(),
          pauseUntil: (at) => budget.pauseUntil(at),
        },
      },
      {
        intervalsUrl: this.env.INTERVALS_URL,
        tokenKey: this.env.PROVIDER_TOKEN_KEY,
      }
    )
    log({ service: SERVICE, event: `import ${end}` })
  }
}

export const HistoryImport = Sentry.instrumentWorkflowWithSentry(
  sentryOptions,
  HistoryImportSteps
)
