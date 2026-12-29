import { errorIdentity } from '@repo/contracts'
import * as Sentry from '@sentry/cloudflare'

import { connect, type SupportConnection } from '@/domain/db/connection'
import {
  type ClerkLookup,
  ClerkRefused,
  findClerkUserByEmail,
} from '@/domain/platform/clerk'
import { log } from '@/domain/platform/log'
import { ROUTE_CONTEXT, scrubEvent } from '@/domain/platform/sentry'
import {
  type Mail,
  matchAgain,
  MOST_BYTES,
  readMail,
  roomFor,
  takeIn,
} from '@/domain/support'

const SERVICE = 'support'

// Deployed, it logs in as trainwise_support through its own Hyperdrive; locally DATABASE_URL is the same login.
type SupportEnv = Env & { readonly HYPERDRIVE?: Hyperdrive }

/** More email came in an hour than is taken from everyone; Sentry hears of it once an hour. */
class SupportMailFull extends Error {
  override readonly name = 'SupportMailFull'
}

/**
 * Thrown so that Cloudflare answers with a temporary failure and the sender's
 * mail server tries again. It says nothing of the email or of a database
 * error, whose message holds its parameters.
 */
class MailPutOff extends Error {
  override readonly name = 'MailPutOff'
}

const withConnection = async <T>(
  env: SupportEnv,
  use: (connection: SupportConnection) => Promise<T>
): Promise<T> => {
  const connection = await connect(
    env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL,
    { login: 'support' }
  )
  try {
    return await use(connection)
  } finally {
    await connection.close()
  }
}

const reportFault = (what: string, error: unknown): void => {
  log({
    service: SERVICE,
    event: `${what} failed`,
    reason: errorIdentity(error),
  })
  Sentry.captureException(error, {
    contexts: { [ROUTE_CONTEXT]: { pattern: `support ${what}` } },
  })
}

// Clerk giving no answer never holds an email up: its ticket is matched on a later night.
const userByEmail = async (
  env: SupportEnv,
  email: string
): Promise<ClerkLookup> => {
  try {
    const found = await findClerkUserByEmail(
      { apiUrl: env.CLERK_API_URL, secretKey: env.CLERK_SECRET_KEY },
      email
    )
    if (found.outcome === 'refused')
      reportFault('match', new ClerkRefused(found.status))
    return found
  } catch (error) {
    reportFault('match', error)
    return { outcome: 'no user' }
  }
}

const store = async (env: SupportEnv, mail: Mail): Promise<void> => {
  const { room, firstOver } = await withConnection(env, (connection) =>
    roomFor(connection, mail)
  )
  if (firstOver) reportFault('taking mail', new SupportMailFull())
  // Clerk is asked no more often than its limit, however much comes in.
  if (
    room === 'no' ||
    (room === 'on an account' &&
      !(await env.CLERK_LIMIT.limit({ key: 'everyone' })).success)
  )
    throw new MailPutOff()
  const user =
    mail.sender === null ? undefined : await userByEmail(env, mail.sender)
  if (room === 'on an account' && user?.outcome !== 'found')
    throw new MailPutOff()
  const taken = await withConnection(env, (connection) =>
    takeIn(connection, mail, user?.outcome === 'found' ? user.userId : null)
  )
  log({ service: SERVICE, event: 'mail stored', outcome: taken.outcome })
}

const receive = async (
  message: ForwardableEmailMessage,
  env: SupportEnv
): Promise<void> => {
  if (message.rawSize > MOST_BYTES) {
    log({ service: SERVICE, event: 'mail refused', reason: 'too large' })
    message.setReject(
      'This email is too large. Please send it again without its attachments.'
    )
    return
  }
  let mail: Mail
  try {
    mail = await readMail(
      await new Response(message.raw).arrayBuffer(),
      message.from
    )
  } catch (error) {
    reportFault('reading mail', error)
    message.setReject(
      'This email could not be read. Please send it again as plain text.'
    )
    return
  }
  try {
    await store(env, mail)
  } catch (error) {
    if (error instanceof MailPutOff) {
      log({ service: SERVICE, event: 'mail put off', reason: 'too much mail' })
      throw error
    }
    reportFault('storing mail', error)
    throw new MailPutOff('The email could not be stored now.')
  }
}

const sentryOptions = (env: SupportEnv) => ({
  // Empty locally, so nothing local reaches Sentry unless a test gives it a stand-in.
  dsn: env.SENTRY_DSN,
  environment: env.ENVIRONMENT,
  // What put an email off is already reported.
  beforeSend: (event: Sentry.ErrorEvent, hint: Sentry.EventHint) =>
    hint.originalException instanceof MailPutOff
      ? null
      : scrubEvent(event, hint.originalException),
})

export default Sentry.withSentry(sentryOptions, {
  email: receive,
  // Once a night, before the jobs Worker's own run.
  scheduled: async (_event, env) => {
    try {
      const matched = await withConnection(env, (connection) =>
        matchAgain(connection, (email) => userByEmail(env, email))
      )
      log({ service: SERVICE, event: 'tickets matched', count: matched })
    } catch (error) {
      reportFault('matching tickets', error)
    }
  },
  // For the local environment's readiness check; deployed, the Worker has no URL.
  fetch: async (request, env) => {
    if (new URL(request.url).pathname !== '/health')
      return new Response(null, { status: 404 })
    await withConnection(env, (connection) => connection.ping())
    return Response.json({ status: 'ok' })
  },
} satisfies ExportedHandler<SupportEnv>)
