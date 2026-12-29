import { routePath } from 'hono/route'
import * as Sentry from '@sentry/cloudflare'
import { type Context, type MiddlewareHandler } from 'hono'

import {
  type EntitlementRefresh,
  type RevenueCatEvent,
  signInTelling,
} from '@/domain/contexts/athletes'
import type {
  Clearing,
  HevyWorkoutSaved,
  WebhookEvent,
} from '@/domain/contexts/providers'
import {
  type AthleteScope,
  connect,
  type Connection as DatabaseConnection,
} from '@/domain/db/connection'
import type { Erasure } from '@/domain/erasure'
import { log } from '@/domain/platform/log'
import type { BrevoSettings } from '@/domain/platform/season-log'
import { ROUTE_CONTEXT } from '@/domain/platform/sentry'
import type { Session } from '@/domain/platform/session'
import { errorIdentity } from '@repo/contracts'

import wrangler from '../wrangler.json' with { type: 'json' }

export const SERVICE = 'api'

/*
 * Deployed, Alchemy binds HYPERDRIVE, whose connection string reaches Neon
 * through Cloudflare's pool. Locally there is no Hyperdrive: dev-env passes
 * DATABASE_URL, the address of the environment's own Postgres.
 */
export type ApiEnv = Env & {
  readonly HYPERDRIVE?: Hyperdrive
  // The jobs Worker's Relay entrypoint, reached without a public URL.
  readonly JOBS: { readonly relay: () => Promise<number> }
  // The jobs Worker's IntervalsWebhooks entrypoint, which records what a webhook asks for every Athlete it names.
  readonly WEBHOOKS: {
    readonly receive: (events: readonly WebhookEvent[]) => Promise<number>
    readonly receiveHevy: (saved: HevyWorkoutSaved) => Promise<number>
    readonly receiveRevenueCat: (event: RevenueCatEvent) => Promise<number>
  }
  // The jobs Worker's Erasure entrypoint, which revokes through the Intervals.icu budget and deletes as trainwise_erasure.
  readonly ERASURE: {
    readonly erase: (
      athleteId: string,
      userId: string,
      addresses: readonly string[]
    ) => Promise<Erasure>
  }
  // The jobs Worker's IntervalsCalendar entrypoint, which deletes TrainWise's events still to come through the Intervals.icu budget.
  readonly CALENDAR: {
    readonly clear: (athleteId: string) => Promise<Clearing>
  }
  // The jobs Worker's Entitlements entrypoint, which reads the Athlete's Entitlement at RevenueCat and stores it as trainwise_mirror.
  readonly ENTITLEMENTS: {
    readonly refresh: (athleteId: string) => Promise<EntitlementRefresh>
  }
}

export const databaseUrlOf = (env: ApiEnv): string => {
  const url = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL
  if (url === '') throw new Error('The API has no database to reach.')
  return url
}

export const brevoOf = (env: ApiEnv): BrevoSettings => ({
  url: env.BREVO_URL,
  apiKey: env.BREVO_API_KEY,
  listId: env.BREVO_LIST_ID,
  doiTemplateId: env.BREVO_DOI_TEMPLATE_ID,
  confirmedUrl: env.SEASON_LOG_CONFIRMED_URL,
})

export type V1 = {
  Bindings: ApiEnv
  Variables: {
    session: Session
    // The Export Token a request came with, set only on the Export it opens.
    exportToken: string | undefined
    // Set once a request signs in its Athlete, for what it logs.
    athlete: { readonly id: string; readonly synthetic: boolean } | undefined
    // The statements the request sent to Postgres so far, for what it logs.
    statements: number | undefined
  }
}

export const athleteFieldsOf = (c: Context<V1>) => {
  const athlete = c.get('athlete')
  return athlete === undefined
    ? {}
    : { athleteId: athlete.id, synthetic: athlete.synthetic }
}

type Budget = {
  [K in keyof ApiEnv]-?: ApiEnv[K] extends RateLimit ? K : never
}[keyof ApiEnv]

const reportUnchecked = (c: Context<V1>, error: unknown): void => {
  log({
    service: SERVICE,
    event: 'budget unchecked',
    reason: errorIdentity(error),
    route: routePath(c),
  })
  Sentry.captureException(error, {
    contexts: { [ROUTE_CONTEXT]: { pattern: routePath(c) } },
  })
}

/*
 * Counts one more use of a budget for the signed-in User, and answers whether
 * it was left, so one account cannot run up costs for everyone.
 */
export const spends = (
  c: Context<V1>,
  budget: Budget,
  unchecked: (error: unknown) => void = (error) => reportUnchecked(c, error)
): Promise<boolean> =>
  // Keep the error handler: it reports the error, and a budget never takes a route down.
  c.env[budget].limit({ key: c.var.session.userId }).then(
    (outcome) => {
      if (!outcome.success)
        log({ service: SERVICE, event: 'budget spent', reason: budget })
      return outcome.success
    },
    (error: unknown) => {
      unchecked(error)
      return true
    }
  )

// A batch can hold many Drafts, so an error is reported once for the request, not once for each.
export const draftsBudgetOf = (c: Context<V1>): (() => Promise<boolean>) => {
  let reported = false
  return () =>
    spends(c, 'DRAFTS_LIMIT', (error) => {
      if (reported) return
      reported = true
      reportUnchecked(c, error)
    })
}

/*
 * Counts a route's requests per signed-in User. The binding cannot say when
 * its window ends, so Retry-After is its whole period.
 */
const withinBudget =
  (budget: Budget): MiddlewareHandler<V1> =>
  async (c, next) =>
    (await spends(c, budget)) ? next() : rateLimited(c, budget)

export const rateLimited = (c: Context<V1>, budget: Budget) => {
  const period =
    wrangler.ratelimits.find(({ name }) => name === budget)?.simple.period ?? 60
  return c.json({ error: 'rate limited' }, 429, {
    'Retry-After': String(period),
  })
}

// 60 pages of 1,000 Activities a minute outpaces any history import, and caps what an app stuck in a loop can cost.
export const updatesBudget = withinBudget('UPDATES_LIMIT')

// One request per send of up to 50 Commands; 60 a minute drains any backlog, and caps an app stuck in a loop.
export const commandsBudget = withinBudget('COMMANDS_LIMIT')

// Each asks Clerk at least twice, and the paywall asks once each time it opens, so 10 a minute caps an app stuck in a loop.
export const offeringBudget = withinBudget('OFFERING_LIMIT')

// Each takes up to two of the 480 requests a minute RevenueCat allows all of TrainWise, so 5 a minute is a purchase and a few taps on Check again.
export const entitlementBudget = withinBudget('ENTITLEMENT_LIMIT')

// Connecting takes two requests, and disconnecting and erasing one each, at Intervals.icu or Hevy; 10 a minute leaves room to retry without one Athlete getting TrainWise throttled.
export const intervalsBudget = withinBudget('INTERVALS_LIMIT')

// Every request about a message, a phone asking every 3 seconds whether an earlier request has answered it included, so 60 a minute caps only an app stuck in a loop.
export const coachRequestsBudget = withinBudget('COACH_REQUESTS_LIMIT')

// Each what-if plans the season twice and forecasts every Goal Event, so 20 a minute is a person trying them, and caps an app stuck in a loop.
export const scenariosBudget = withinBudget('SCENARIOS_LIMIT')

// Each Export reads every record of a range of Weeks, and Export Tokens change rarely, so 10 a minute is a person or a script, and caps one stuck in a loop.
export const exportsBudget = withinBudget('EXPORTS_LIMIT')

// Each reads every row the Athlete has, so 3 a minute is one and a few retries, and caps an app stuck in a loop.
export const dataCopyBudget = withinBudget('DATA_COPY_LIMIT')

// A lost nudge only delays a message until the hourly relay, so it is reported, not retried.
export const nudgeRelay = <E extends { Bindings: ApiEnv }>(
  c: Context<E>
): void => {
  c.executionCtx.waitUntil(
    c.env.JOBS.relay().then(
      () => {},
      async (error: unknown) => {
        log({
          service: SERVICE,
          event: 'relay nudge failed',
          reason: errorIdentity(error),
        })
        Sentry.captureException(error, {
          contexts: { [ROUTE_CONTEXT]: { pattern: 'relay nudge' } },
        })
        await Sentry.flush(2000)
      }
    )
  )
}

export const withConnection = async <T>(
  c: Context<V1>,
  work: (connection: DatabaseConnection) => Promise<T>
): Promise<T> => {
  const connection = await connect(databaseUrlOf(c.env), {
    relay: () => nudgeRelay(c),
    onStatement: () => c.set('statements', (c.get('statements') ?? 0) + 1),
  })
  try {
    return await work(connection)
  } finally {
    c.executionCtx.waitUntil(connection.close())
  }
}

// One transaction: a fault thrown by `work` rolls back everything it wrote.
export const inAthleteTransaction = <T>(
  c: Context<V1>,
  connection: DatabaseConnection,
  work: (scope: AthleteScope) => Promise<T>
): Promise<T> =>
  connection.asUser(c.var.session.userId, async (user) => {
    const { scope, synthetic } = await signInTelling(user)
    c.set('athlete', { id: scope.athleteId, synthetic })
    return work(scope)
  })

export const asSignedInAthlete = <T>(
  c: Context<V1>,
  work: (scope: AthleteScope) => Promise<T>
): Promise<T> =>
  withConnection(c, (connection) => inAthleteTransaction(c, connection, work))
