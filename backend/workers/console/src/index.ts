import {
  type AthleteChecks,
  type AthletePage,
  AuditFilter,
  type AuditPage,
  type AuditTab,
  type AuditWhy,
  type ConnectAgain,
  type ConsoleBackend,
  type ConsoleSearch,
  type DeliveryTab,
  type DidAgain,
  DoneAgain,
  type EmailOutcome,
  errorIdentity,
  type HealthData,
  type HealthWhy,
  type RaisedSpendCap,
  type SeasonPlanTab,
  SpendCapRaise,
  type SubscriptionTab,
  type Ticket,
  type TicketFilter,
  TicketMove,
  type TicketReplied,
  type TicketReplyDraft,
  TicketNumber,
  type TicketsPage,
  type TicketState,
  type TimelineTab,
} from '@repo/contracts'
import * as Sentry from '@sentry/cloudflare'
import { WorkerEntrypoint } from 'cloudflare:workers'

import {
  type RevenueCatAnswer,
  RevenueCatRefused,
} from '@/domain/contexts/athletes'
import {
  type AskRevenueCat,
  askAgain,
  askToConnectAgain,
  auditLog,
  type CheckFailed,
  connectAgainEmail,
  openAthlete,
  openAuditTab,
  openDeliveryTab,
  closeHealthData,
  openHealthData,
  openSeasonPlanTab,
  openSubscriptionTab,
  openTimelineTab,
  raiseSpendCap,
  readHealthData,
  runChecksAgain,
  search,
} from '@/domain/console'
import {
  connect,
  type ConsoleConnection,
  type HealthConnection,
  type TicketsConnection,
} from '@/domain/db/connection'
import {
  ClerkRefused,
  findClerkUserByEmail,
  primaryAddressOf,
} from '@/domain/platform/clerk'
import {
  type EmailBinding,
  EmailRefused,
  type OutgoingEmail,
  sendEmail,
  type Sending,
} from '@/domain/platform/email'
import { launchSettingsOf } from '@/domain/platform/launch'
import { log } from '@/domain/platform/log'
import { ROUTE_CONTEXT, scrubEvent } from '@/domain/platform/sentry'
import {
  isTicket,
  listTickets,
  moveTicket,
  openTicket,
  replyToTicket,
} from '@/domain/support'

const SERVICE = 'console'

// Deployed, HYPERDRIVE logs in as trainwise_console, HEALTH_HYPERDRIVE as trainwise_console_health and TICKETS_HYPERDRIVE as trainwise_console_tickets; locally the three URLs are the same logins.
type ConsoleEnv = Omit<Env, 'JOBS' | 'EMAIL'> & {
  // Cloudflare's Email Sending, from support's address alone; a fake locally.
  readonly EMAIL: EmailBinding
  // The jobs Worker's Relay entrypoint, which sends what an operator asked for and waits for it.
  readonly JOBS: {
    relayAndWait(messageId: string): Promise<'waiting' | 'handled' | 'dead'>
  }
  readonly HYPERDRIVE?: Hyperdrive
  readonly HEALTH_HYPERDRIVE?: Hyperdrive
  readonly TICKETS_HYPERDRIVE?: Hyperdrive
  // The jobs Worker's RevenueCatLook entrypoint, which holds RevenueCat's key, so this Worker does not.
  readonly REVENUECAT: {
    readonly read: (
      athleteId: string
    ) => Promise<
      | RevenueCatAnswer
      | { readonly outcome: 'refused'; readonly status: number }
    >
  }
}

const closing = async <
  Opened extends { readonly close: () => Promise<void> },
  T,
>(
  connection: Opened,
  use: (connection: Opened) => Promise<T>
): Promise<T> => {
  try {
    return await use(connection)
  } finally {
    await connection.close()
  }
}

const reachable = (url: string): string => {
  if (url === '') throw new Error('The console API has no database to reach.')
  return url
}

const withConnection = async <T>(
  env: ConsoleEnv,
  use: (connection: ConsoleConnection) => Promise<T>
): Promise<T> =>
  closing(
    await connect(
      reachable(env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL),
      { login: 'console' }
    ),
    use
  )

const withHealthConnection = async <T>(
  env: ConsoleEnv,
  use: (connection: HealthConnection) => Promise<T>
): Promise<T> =>
  closing(
    await connect(
      reachable(
        env.HEALTH_HYPERDRIVE?.connectionString ?? env.HEALTH_DATABASE_URL
      ),
      { login: 'console-health' }
    ),
    use
  )

const withTicketsConnection = async <T>(
  env: ConsoleEnv,
  use: (connection: TicketsConnection) => Promise<T>
): Promise<T> =>
  closing(
    await connect(
      reachable(
        env.TICKETS_HYPERDRIVE?.connectionString ?? env.TICKETS_DATABASE_URL
      ),
      { login: 'console-tickets' }
    ),
    use
  )

/** All the console's Worker learns of a fault, already reported here, since a database error's message holds its parameters. */
class ConsoleFault extends Error {
  override readonly name = 'ConsoleFault'
}

const reportFault = (what: string, error: unknown): void => {
  log({
    service: SERVICE,
    event: `${what} failed`,
    reason: errorIdentity(error),
  })
  Sentry.captureException(error, {
    contexts: { [ROUTE_CONTEXT]: { pattern: `console ${what}` } },
  })
}

// Reported here, since the page still opens and shows only that the check has no answer.
const checkFailed: CheckFailed = (check, error) =>
  reportFault(`${check} check`, error)

const answering = async <T>(
  method: keyof ConsoleBackend,
  answer: () => Promise<T>
): Promise<T> => {
  try {
    return await answer()
  } catch (error) {
    reportFault(method, error)
    throw new ConsoleFault(`The console API could not answer ${method}.`)
  }
}

// A refusal is TrainWise's own fault, such as a revoked key, so it is reported; the operator learns only that Clerk gave no answer.
const userByEmail = async (env: ConsoleEnv, email: string) => {
  const found = await findClerkUserByEmail(
    { apiUrl: env.CLERK_API_URL, secretKey: env.CLERK_SECRET_KEY },
    email
  )
  if (found.outcome !== 'refused') return found
  const refused = new ClerkRefused(found.status)
  log({
    service: SERVICE,
    event: 'search refused by Clerk',
    status: found.status,
  })
  Sentry.captureException(refused, {
    contexts: { [ROUTE_CONTEXT]: { pattern: 'console search' } },
  })
  return { outcome: 'unavailable' } as const
}

// The message is recorded by now, so with the jobs Worker out of reach it only waits for the hourly relay.
const outcomeOf = async (
  env: ConsoleEnv,
  messageId: string
): Promise<'ran' | 'running' | 'gave up'> => {
  try {
    const fate = await env.JOBS.relayAndWait(messageId)
    if (fate === 'waiting') return 'running'
    return fate === 'handled' ? 'ran' : 'gave up'
  } catch (error) {
    reportFault('relay', error)
    return 'running'
  }
}

// Several jobs asked for as one: ran once all did, and given up when any was.
const outcomeOfAll = async (
  env: ConsoleEnv,
  messageIds: readonly string[]
): Promise<'ran' | 'running' | 'gave up'> => {
  const outcomes = await Promise.all(
    messageIds.map((messageId) => outcomeOf(env, messageId))
  )
  if (outcomes.includes('gave up')) return 'gave up'
  return outcomes.includes('running') ? 'running' : 'ran'
}

const checksNow = (
  env: ConsoleEnv,
  operator: string,
  why: AuditWhy,
  athleteId: string
): Promise<AthleteChecks | null> =>
  withConnection(env, (connection) =>
    runChecksAgain(
      connection,
      operator,
      why,
      athleteId,
      launchSettingsOf(env),
      checkFailed
    )
  )

// Reported here, since what is stored still shows, beside that RevenueCat could not be read.
const askRevenueCat =
  (env: ConsoleEnv): AskRevenueCat =>
  async (athleteId) => {
    try {
      const answer = await env.REVENUECAT.read(athleteId)
      if (answer.outcome !== 'refused') return answer
      throw new RevenueCatRefused(answer.status)
    } catch (error) {
      reportFault('reading RevenueCat', error)
      return { outcome: 'failed' }
    }
  }

// Only what someone can fix is reported: not a domain still to be set up, or an address that takes no email.
const sendFromSupport = async (
  env: ConsoleEnv,
  email: OutgoingEmail
): Promise<Sending> => {
  const sending = await sendEmail(env.EMAIL, email)
  if (sending.outcome === 'sent') return sending
  if (
    sending.outcome === 'failed' &&
    (sending.why === 'not set up' || sending.why === 'address refused')
  )
    log({ service: SERVICE, event: 'email not sent', reason: sending.code })
  else reportFault('sending email', new EmailRefused(sending.code))
  return sending
}

const outcomeOfSending = (sending: Sending): EmailOutcome => ({
  outcome: sending.outcome,
  failure: sending.outcome === 'failed' ? sending.why : null,
})

const sentryOptions = (env: ConsoleEnv) => ({
  // Empty locally, so nothing local reaches Sentry unless a test gives it a stand-in.
  dsn: env.SENTRY_DSN,
  environment: env.ENVIRONMENT,
  beforeSend: (event: Sentry.ErrorEvent, hint: Sentry.EventHint) =>
    hint.originalException instanceof ConsoleFault
      ? null
      : scrubEvent(event, hint.originalException),
})

export default {
  // For the local environment's readiness check; deployed, the Worker has no URL.
  fetch: async (request, env) => {
    if (new URL(request.url).pathname !== '/health')
      return new Response(null, { status: 404 })
    await withConnection(env, (connection) => connection.ping())
    return Response.json({ status: 'ok' })
  },
} satisfies ExportedHandler<ConsoleEnv>

// The console Worker's service binding, and the only way in; that Worker has checked the operator's Access token.
class ConsoleApi
  extends WorkerEntrypoint<ConsoleEnv>
  implements ConsoleBackend
{
  async athlete(
    operator: string,
    why: AuditWhy,
    athleteId: string
  ): Promise<AthletePage | null> {
    return answering('athlete', () =>
      withConnection(this.env, (connection) =>
        openAthlete(
          connection,
          operator,
          why,
          athleteId,
          launchSettingsOf(this.env),
          checkFailed
        )
      )
    )
  }

  async search(
    operator: string,
    why: AuditWhy,
    query: string
  ): Promise<ConsoleSearch> {
    return answering('search', () =>
      withConnection(this.env, (connection) =>
        search(
          connection,
          {
            userByEmail: (email) => userByEmail(this.env, email),
            isTicket: (ticketNumber) =>
              withTicketsConnection(this.env, (tickets) =>
                isTicket(tickets, ticketNumber)
              ),
          },
          operator,
          why,
          query
        )
      )
    )
  }

  async auditLinesOf(
    operator: string,
    why: AuditWhy,
    athleteId: string,
    before?: number
  ): Promise<AuditTab | null> {
    return answering('auditLinesOf', () =>
      withConnection(this.env, (connection) =>
        openAuditTab(connection, operator, why, athleteId, before)
      )
    )
  }

  async deliveryOf(
    operator: string,
    why: AuditWhy,
    athleteId: string
  ): Promise<DeliveryTab | null> {
    return answering('deliveryOf', () =>
      withConnection(this.env, (connection) =>
        openDeliveryTab(connection, operator, why, athleteId)
      )
    )
  }

  async seasonPlanOf(
    operator: string,
    why: AuditWhy,
    athleteId: string
  ): Promise<SeasonPlanTab | null> {
    return answering('seasonPlanOf', () =>
      withConnection(this.env, (connection) =>
        openSeasonPlanTab(connection, operator, why, athleteId)
      )
    )
  }

  async subscriptionOf(
    operator: string,
    why: AuditWhy,
    athleteId: string
  ): Promise<SubscriptionTab | null> {
    return answering('subscriptionOf', () =>
      withConnection(this.env, (connection) =>
        openSubscriptionTab(
          connection,
          operator,
          why,
          athleteId,
          launchSettingsOf(this.env),
          askRevenueCat(this.env)
        )
      )
    )
  }

  async timelineOf(
    operator: string,
    why: AuditWhy,
    athleteId: string
  ): Promise<TimelineTab | null> {
    return answering('timelineOf', () =>
      withConnection(this.env, (connection) =>
        openTimelineTab(connection, operator, why, athleteId)
      )
    )
  }

  async openHealthData(
    operator: string,
    why: HealthWhy,
    athleteId: string
  ): Promise<boolean> {
    return answering('openHealthData', () =>
      withConnection(this.env, (connection) =>
        openHealthData(connection, operator, why, athleteId)
      )
    )
  }

  async healthDataOf(
    operator: string,
    athleteId: string
  ): Promise<HealthData | null> {
    return answering('healthDataOf', () =>
      withHealthConnection(this.env, (connection) =>
        readHealthData(connection, operator, athleteId)
      )
    )
  }

  async closeHealthData(operator: string, athleteId: string): Promise<true> {
    return answering('closeHealthData', () =>
      withHealthConnection(this.env, async (connection) => {
        await closeHealthData(connection, operator, athleteId)
        return true as const
      })
    )
  }

  async doAgain(
    operator: string,
    why: AuditWhy,
    athleteId: string,
    what: DoneAgain
  ): Promise<DidAgain | null> {
    return answering('doAgain', async () => {
      const asked = await withConnection(this.env, (connection) =>
        askAgain(connection, operator, why, athleteId, DoneAgain.parse(what))
      )
      if (asked === null) return null
      if (asked === 'synthetic') return { outcome: 'synthetic' }
      const outcome = await outcomeOfAll(this.env, asked.messageIds)
      const checks = await checksNow(this.env, operator, why, athleteId)
      return checks && { outcome, alreadyAsked: asked.alreadyAsked, checks }
    })
  }

  async raiseSpendCap(
    operator: string,
    why: AuditWhy,
    athleteId: string,
    raise: SpendCapRaise
  ): Promise<RaisedSpendCap | null> {
    return answering('raiseSpendCap', async () => {
      const outcome = await withConnection(this.env, (connection) =>
        raiseSpendCap(
          connection,
          operator,
          why,
          athleteId,
          SpendCapRaise.parse(raise)
        )
      )
      if (outcome === null) return null
      if (outcome === 'synthetic') return { outcome }
      const checks = await checksNow(this.env, operator, why, athleteId)
      return checks && { outcome, checks }
    })
  }

  async checksOf(
    operator: string,
    why: AuditWhy,
    athleteId: string
  ): Promise<AthleteChecks | null> {
    return answering('checksOf', () =>
      checksNow(this.env, operator, why, athleteId)
    )
  }

  async tickets(_operator: string, filter: TicketFilter): Promise<TicketsPage> {
    return answering('tickets', () =>
      withTicketsConnection(this.env, (connection) =>
        listTickets(connection, filter)
      )
    )
  }

  async ticket(operator: string, ticketNumber: number): Promise<Ticket | null> {
    return answering('ticket', () =>
      withTicketsConnection(this.env, (connection) =>
        openTicket(connection, operator, TicketNumber.parse(ticketNumber))
      )
    )
  }

  async moveTicket(
    operator: string,
    ticketNumber: number,
    to: TicketMove
  ): Promise<TicketState | null> {
    return answering('moveTicket', () =>
      withTicketsConnection(this.env, (connection) =>
        moveTicket(
          connection,
          operator,
          TicketNumber.parse(ticketNumber),
          TicketMove.parse(to)
        )
      )
    )
  }

  async replyToTicket(
    operator: string,
    ticketNumber: number,
    draft: TicketReplyDraft
  ): Promise<TicketReplied | null> {
    return answering('replyToTicket', () =>
      withTicketsConnection(this.env, (connection) =>
        replyToTicket(
          connection,
          operator,
          TicketNumber.parse(ticketNumber),
          draft,
          (email) => sendFromSupport(this.env, email)
        )
      )
    )
  }

  async emailToConnectAgain(
    operator: string,
    why: AuditWhy,
    athleteId: string
  ): Promise<ConnectAgain | null> {
    return answering('emailToConnectAgain', async () => {
      const asked = await withConnection(this.env, (connection) =>
        askToConnectAgain(connection, operator, why, athleteId)
      )
      if (asked === null) return null
      if (typeof asked === 'string') return { outcome: asked }
      const found = await primaryAddressOf(
        {
          apiUrl: this.env.CLERK_API_URL,
          secretKey: this.env.CLERK_SECRET_KEY,
        },
        asked.userId
      )
      if (found.outcome === 'refused')
        reportFault('finding an address', new ClerkRefused(found.status))
      if (found.outcome !== 'found') return { outcome: 'unavailable' }
      if (found.address === null) return { outcome: 'no address' }
      return outcomeOfSending(
        await sendFromSupport(
          this.env,
          connectAgainEmail(found.address, asked.lost)
        )
      )
    })
  }

  async auditLog(_operator: string, filter: AuditFilter): Promise<AuditPage> {
    return answering('auditLog', () =>
      withConnection(this.env, (connection) =>
        connection.withoutAthlete((tx) =>
          auditLog(tx, AuditFilter.parse(filter))
        )
      )
    )
  }
}

export const Console = Sentry.withSentry(sentryOptions, ConsoleApi)
