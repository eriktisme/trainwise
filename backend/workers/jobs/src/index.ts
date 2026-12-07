import * as Sentry from '@sentry/cloudflare'
import {
  WorkerEntrypoint,
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from 'cloudflare:workers'

import { connect, type Connection } from '@/domain/db/connection'
import {
  forgetHandled,
  type Handler,
  handleOnce,
  markDead,
  type MessageType,
  type QueuedMessage,
  relayWaiting,
} from '@/domain/outbox'
import { errorIdentity, log } from '@/domain/platform/log'
import { ROUTE_CONTEXT, scrubEvent } from '@/domain/platform/sentry'

import { runOf } from './schedule'

const SERVICE = 'jobs'
const KEEP_HANDLED_DAYS = 14

/*
 * Deployed, Alchemy binds HYPERDRIVE, which logs in as trainwise_jobs_worker.
 * Locally dev-env passes DATABASE_URL, the same login on the environment's
 * own Postgres.
 */
export type JobsEnv = Env & { readonly HYPERDRIVE?: Hyperdrive }

const withConnection = async <T>(
  env: JobsEnv,
  use: (connection: Connection) => Promise<T>
): Promise<T> => {
  const url = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL
  if (url === '') throw new Error('The jobs Worker has no database to reach.')
  const connection = await connect(url)
  try {
    return await use(connection)
  } finally {
    await connection.close()
  }
}

// One per message type; #15 and #16 add the real ones.
const HANDLERS: Readonly<Record<MessageType, Handler>> = {
  noop: async () => {},
}

const handlerOf = (type: string): Handler | undefined =>
  Object.hasOwn(HANDLERS, type) ? HANDLERS[type as MessageType] : undefined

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
        const handle = handlerOf(type)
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
  /*
   * Only /health, which the local environment waits for. Deployed, the Worker
   * has no public URL, so nothing can call it.
   */
  fetch: async (request, env) => {
    if (new URL(request.url).pathname !== '/health')
      return new Response(null, { status: 404 })
    await withConnection(env, (connection) => connection.ping())
    return Response.json({ status: 'ok' })
  },

  scheduled: async (controller, env) => {
    const run = runOf(controller.cron)
    if (run === undefined)
      throw new Error('A Cron Trigger has no run in schedule.ts.')
    if (run === 'relay') {
      await relay(env, 'hourly')
      return
    }
    // One instance a night, so a repeated trigger cannot start a second.
    const night = new Date(controller.scheduledTime).toISOString().slice(0, 10)
    await env.NIGHTLY_RUN.create({ id: `nightly-${night}` })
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

/*
 * What the API calls through its service binding once a transaction that
 * recorded a message has committed, so a message waits for no Cron Trigger.
 * A failure is the caller's to report; the hourly run picks the message up.
 */
export class Relay extends WorkerEntrypoint<JobsEnv> {
  async relay(): Promise<number> {
    return relay(this.env, 'on request')
  }
}

/** What runs once a night, each step retried on its own; #16 adds the nightly Sync. */
class NightlyRunSteps extends WorkflowEntrypoint<JobsEnv> {
  override async run(event: WorkflowEvent<unknown>, step: WorkflowStep) {
    const before = new Date(
      event.timestamp.getTime() - KEEP_HANDLED_DAYS * 24 * 60 * 60 * 1000
    )
    const forgotten = await step.do('forget handled messages', () =>
      withConnection(this.env, (connection) =>
        forgetHandled(connection, before)
      )
    )
    log({
      service: SERVICE,
      event: 'handled messages forgotten',
      count: forgotten.messages,
    })
  }
}

export const NightlyRun = Sentry.instrumentWorkflowWithSentry(
  sentryOptions,
  NightlyRunSteps
)
