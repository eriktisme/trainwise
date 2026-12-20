import { BadRequestError } from '@anthropic-ai/sdk'
import {
  AskCoach,
  Athlete,
  COACH_TURNS_PER_PAGE,
  CoachEnding,
  CoachEvent,
  type Command,
  COMMAND_PAYLOADS,
  CommandAnswers,
  CommandBatch,
  ConnectHevy,
  HevyAuthorization,
  ConnectIntervals,
  ErasedAccount,
  ErasureRefusal,
  EXERCISE_LIST_PARAMETER,
  ExploreScenario,
  heldSeasonPlans,
  MOST_EXERCISE_MARKS,
  MOST_LISTED_EXERCISES,
  HevyRefusal,
  type ImportProgress,
  type IntervalsConnection,
  IntervalsRefusal,
  FOREGROUND_PARAMETER,
  TEST_DAYS_AHEAD_HEADER,
  TIME_ZONE_HEADER,
  UpdatePage,
  errorIdentity,
} from '@repo/contracts'
import * as Sentry from '@sentry/cloudflare'
import { type Context, Hono, type MiddlewareHandler } from 'hono'
import { routePath } from 'hono/route'
import { streamSSE } from 'hono/streaming'

import {
  AccountErased,
  athleteOfUser,
  availabilityOf,
  chosenSportsOf,
  agreedToCoach,
  consentsOf,
  storedCoachSettingsOf,
  currentAthlete,
  interruptionsOf,
  keepTimeZone,
  type MirroredThresholds,
  signInTelling,
  thresholdHistoryOf,
  thresholdsOf,
} from '@/domain/contexts/athletes'
import {
  askCoach,
  callsTheModel,
  claudeClient,
  coachTurnsSettledAfter,
  conversationsOf,
  workoutReviewsOf,
  insightsOf,
  noticeInsights,
  raceRecapsOf,
  smallerWinsOfWeek,
  SpendNearCap,
  ClearingRefused,
  ToolFailed,
} from '@/domain/contexts/coaching'
import {
  appReturnUrl,
  askForHevyWorkouts,
  askForMorningWellness,
  type Clearing,
  type Connection,
  disconnectHevy,
  finishConnectingHevy,
  HEVY_APP_RETURN_URL,
  HevyWebhookBody,
  isFromHevy,
  startConnectingHevy,
  hevyConnectionOf,
  disconnectIntervals,
  finishConnectingIntervals,
  type Import,
  intervalsConnectionOf,
  intervalsImportOf,
  IntervalsWebhookBody,
  IntervalsWebhookSecret,
  workoutDeliveriesOf,
  exerciseListOf,
  type ProvidersSettings,
  startConnectingIntervals,
  type HevyWorkoutSaved,
  type WebhookEvent,
  WEBHOOK_EVENTS_AT_ONCE,
  webhookEventsOf,
} from '@/domain/contexts/providers'
import {
  exerciseChangesOf,
  exerciseMarksOf,
  exploreScenario,
  forecastsOf,
  goalEventsOf,
  lastPageOf,
  offerEasierDay,
  offerThresholdTests,
  proposalsOf,
  raceWeekNear,
  recentPainReportsOf,
  notPlannedOf,
  seasonPlansOf,
  thresholdProposalsOf,
  weeklyReviewOf,
} from '@/domain/contexts/planning'
import { handleCommands } from '@/domain/contexts/sync'
import { readinessToday } from '@/domain/contexts/wellness'
import { knownTimeZone } from '@/domain/platform/time-zone'
import {
  activityChangesAfter,
  missedWorkoutsOf,
} from '@/domain/contexts/training'
import {
  type AthleteScope,
  connect,
  type Connection as DatabaseConnection,
} from '@/domain/db/connection'
import { ClaudeRefused, type Erasure } from '@/domain/erasure'
import { messageIdFor, recordMessage } from '@/domain/outbox'
import {
  ClerkRefused,
  ClerkWebhookSecretMalformed,
  clerkWebhookOf,
  deleteClerkUser,
} from '@/domain/platform/clerk'
import { log, OBJECTIVE_EVENTS } from '@/domain/platform/log'
import { ROUTE_CONTEXT } from '@/domain/platform/sentry'
import { isSharedSecret } from '@/domain/platform/secret'
import { checkSession, type Session } from '@/domain/platform/session'

import wrangler from '../wrangler.json' with { type: 'json' }
import { commandHandlersFor } from './commands'
import {
  exerciseChangesForPhone,
  holdsFormat,
  proposalsForPhone,
  notPlannedForPhone,
  seasonPlansForPhone,
} from './season-plans'
import { thresholdProposalsForPhone } from './threshold-proposals'
import { decodeCursor, encodeCursor } from './update-cursor'
import { forecastsForPhone } from './forecasts'
import { insightsForPhone } from './insights'
import { racesForPhone } from './races'
import { raceWeeksForPhone } from './race-weeks'
import { scenarioForPhone } from './scenarios'
import { weeklyReviewForPhone } from './weekly-review'
import { workoutOptionsForPhone } from './workout-options'

const SERVICE = 'api'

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
  }
  // The jobs Worker's Erasure entrypoint, which revokes through the Intervals.icu budget and deletes as trainwise_erasure.
  readonly ERASURE: {
    readonly erase: (athleteId: string, userId: string) => Promise<Erasure>
  }
  // The jobs Worker's IntervalsCalendar entrypoint, which deletes TrainWise's events still to come through the Intervals.icu budget.
  readonly CALENDAR: {
    readonly clear: (athleteId: string) => Promise<Clearing>
  }
}

const databaseUrlOf = (env: ApiEnv): string => {
  const url = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL
  if (url === '') throw new Error('The API has no database to reach.')
  return url
}

export const app = new Hono<{ Bindings: ApiEnv }>()

type V1 = {
  Bindings: ApiEnv
  Variables: {
    session: Session
    // Set once a request signs in its Athlete, for what it logs.
    athlete: { readonly id: string; readonly synthetic: boolean } | undefined
    // The statements the request sent to Postgres so far, for what it logs.
    statements: number | undefined
  }
}

/*
 * Everything under /v1 belongs to a signed-in person. A request without a
 * current Clerk session is refused before any route runs.
 */
const v1 = new Hono<V1>()

const athleteFieldsOf = (c: Context<V1>) => {
  const athlete = c.get('athlete')
  return athlete === undefined
    ? {}
    : { athleteId: athlete.id, synthetic: athlete.synthetic }
}

// Every answer to the app, refusals and faults included, so the share that worked can be measured; the health check and webhooks are outside /v1.
v1.use(async (c, next) => {
  const started = Date.now()
  await next()
  log({
    service: SERVICE,
    event: OBJECTIVE_EVENTS.requestAnswered,
    route: routePath(c, -1),
    status: c.res.status,
    ms: Date.now() - started,
    statements: c.get('statements') ?? 0,
    ...athleteFieldsOf(c),
  })
})

// Only locally, for the tests: anyone signed in could fill a deployed outbox with it.
v1.use('/noop', async (c, next) =>
  c.env.ENVIRONMENT === 'local' ? next() : c.json({ error: 'not found' }, 404)
)

v1.use(async (c, next) => {
  const check = await checkSession(c.req.header('Authorization'), {
    jwtKey: c.env.CLERK_JWT_KEY,
    issuer: c.env.CLERK_ISSUER,
  })
  if (!check.ok) {
    log({ service: SERVICE, event: 'session refused', reason: check.reason })
    return c.json({ error: 'unauthenticated' }, 401)
  }
  c.set('session', check.session)
  return next()
})

type Budget = {
  [K in keyof ApiEnv]-?: ApiEnv[K] extends RateLimit ? K : never
}[keyof ApiEnv]

const reportUnchecked = (c: Context<V1>, error: unknown): void => {
  log({
    service: SERVICE,
    event: 'budget unchecked',
    reason: errorIdentity(error),
    route: c.req.routePath,
  })
  Sentry.captureException(error, {
    contexts: { [ROUTE_CONTEXT]: { pattern: c.req.routePath } },
  })
}

/*
 * Counts one more use of a budget for the signed-in User, and answers whether
 * it was left, so one account cannot run up costs for everyone.
 */
const spends = (
  c: Context<V1>,
  budget: Budget,
  unchecked: (error: unknown) => void = (error) => reportUnchecked(c, error)
): Promise<boolean> =>
  // Fails open, so an outage of Cloudflare's limiter never takes a route down with it.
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

// A batch can hold many Drafts, so a limiter outage is reported once for the request, not once for each.
const draftsBudgetOf = (c: Context<V1>): (() => Promise<boolean>) => {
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

const rateLimited = (c: Context<V1>, budget: Budget) => {
  const period =
    wrangler.ratelimits.find(({ name }) => name === budget)?.simple.period ?? 60
  return c.json({ error: 'rate limited' }, 429, {
    'Retry-After': String(period),
  })
}

// 60 pages of 1,000 Activities a minute outpaces any history import, and caps what an app stuck in a loop can cost.
const updatesBudget = withinBudget('UPDATES_LIMIT')

// One request per send of up to 50 Commands; 60 a minute drains any backlog, and caps an app stuck in a loop.
const commandsBudget = withinBudget('COMMANDS_LIMIT')

// Connecting takes two requests, and disconnecting and erasing one each, at Intervals.icu or Hevy; 10 a minute leaves room to retry without one Athlete getting TrainWise throttled.
const intervalsBudget = withinBudget('INTERVALS_LIMIT')

// Every request about a message, a phone asking every 3 seconds whether an earlier request has answered it included, so 60 a minute caps only an app stuck in a loop.
const coachRequestsBudget = withinBudget('COACH_REQUESTS_LIMIT')

// Each what-if plans the season twice and forecasts every Goal Event, so 20 a minute is a person trying them, and caps an app stuck in a loop.
const scenariosBudget = withinBudget('SCENARIOS_LIMIT')

// A lost nudge only delays a message until the hourly relay, so it is reported, not retried.
const nudgeRelay = <E extends { Bindings: ApiEnv }>(c: Context<E>): void => {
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

const withConnection = async <T>(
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
const inAthleteTransaction = <T>(
  c: Context<V1>,
  connection: DatabaseConnection,
  work: (scope: AthleteScope) => Promise<T>
): Promise<T> =>
  connection.asUser(c.var.session.userId, async (user) => {
    const { scope, synthetic } = await signInTelling(user)
    c.set('athlete', { id: scope.athleteId, synthetic })
    return work(scope)
  })

const asSignedInAthlete = <T>(
  c: Context<V1>,
  work: (scope: AthleteScope) => Promise<T>
): Promise<T> =>
  withConnection(c, (connection) => inAthleteTransaction(c, connection, work))

v1.get('/me', async (c) => {
  const athlete = await asSignedInAthlete(c, currentAthlete)
  return c.json(
    Athlete.parse({
      id: athlete.id,
      synthetic: athlete.synthetic,
      createdAt: athlete.createdAt.toISOString(),
    })
  )
})

const unavailable = (c: Context<V1>, retryAfterSeconds: number) =>
  c.json(ErasureRefusal.parse({ error: 'unavailable' }), 503, {
    'Retry-After': String(retryAfterSeconds),
  })

// Clerk gave no Retry-After, so the Athlete is asked to try again after a minute.
const CLERK_RETRY_AFTER_SECONDS = 60

/*
 * Erases the signed-in person's account, as domain/erasure/README.md
 * describes: the token is revoked and every row deleted in the jobs Worker,
 * then the User is deleted at Clerk. Each step done twice changes nothing,
 * so after any failure the same request finishes it. It never makes an
 * Athlete, so a retry after the rows are gone goes straight to Clerk.
 */
v1.delete('/me', intervalsBudget, async (c) => {
  const userId = c.var.session.userId
  const athleteNow = () =>
    withConnection(c, (connection) => connection.asUser(userId, athleteOfUser))
  const athlete = await athleteNow()
  if (athlete?.synthetic === true)
    return c.json(ErasureRefusal.parse({ error: 'synthetic athlete' }), 403)
  if (athlete !== undefined) {
    const erasure = await c.env.ERASURE.erase(athlete.id, userId)
    if (erasure.outcome === 'unavailable') {
      if (erasure.refused === undefined)
        log({
          service: SERVICE,
          event: 'erasure delayed',
          reason: `${erasure.waitingOn} unavailable`,
        })
      else {
        // As Clerk's refusal is: TrainWise's fault, reported, and the Athlete asked to try again; the status names no one.
        log({
          service: SERVICE,
          event: 'erasure failed',
          reason: `anthropic refused ${erasure.refused}`,
        })
        Sentry.captureException(new ClaudeRefused(erasure.refused), {
          contexts: { [ROUTE_CONTEXT]: { pattern: c.req.routePath } },
        })
      }
      return unavailable(c, erasure.retryAfterSeconds)
    }
    // Deleting the User at Clerk cannot be undone, so it waits until nothing of theirs is left here.
    if ((await athleteNow()) !== undefined) {
      log({ service: SERVICE, event: 'erasure delayed', reason: 'rows left' })
      return unavailable(c, CLERK_RETRY_AFTER_SECONDS)
    }
  }
  const clerk = await deleteClerkUser(
    { apiUrl: c.env.CLERK_API_URL, secretKey: c.env.CLERK_SECRET_KEY },
    userId
  )
  if (clerk.outcome === 'unavailable') {
    log({
      service: SERVICE,
      event: 'erasure delayed',
      reason: 'clerk unavailable',
    })
    return unavailable(c, clerk.retryAfterSeconds ?? CLERK_RETRY_AFTER_SECONDS)
  }
  if (clerk.outcome === 'refused') {
    // A refusal is TrainWise's fault, such as a revoked key, so it is reported; the status names no one.
    log({
      service: SERVICE,
      event: 'erasure failed',
      reason: `clerk refused ${clerk.status}`,
    })
    Sentry.captureException(new ClerkRefused(clerk.status), {
      contexts: { [ROUTE_CONTEXT]: { pattern: c.req.routePath } },
    })
    return unavailable(c, CLERK_RETRY_AFTER_SECONDS)
  }
  log({ service: SERVICE, event: 'account erased' })
  return c.json(ErasedAccount.parse({ status: 'erased' }))
})

// About 200 KB of Activities: a 10,000-Activity history reaches a phone in 10 pages, well inside the 60 a minute.
const UPDATE_PAGE_SIZE = 1000

const thresholdsForPhone = (thresholds: MirroredThresholds | undefined) =>
  thresholds === undefined
    ? null
    : {
        restingHeartRate: thresholds.restingHeartRate,
        mirroredAt: thresholds.mirroredAt.toISOString(),
        sports: thresholds.sports.map((sport) => ({
          ...sport,
          setAt: sport.setAt?.toISOString() ?? null,
        })),
      }

const progressOf = (imported: Import | undefined): ImportProgress | null =>
  imported === undefined
    ? null
    : {
        status: imported.status,
        activities: imported.activities,
        startedAt: imported.connectedAt.toISOString(),
        finishedAt: imported.finishedAt?.toISOString() ?? null,
      }

// A stored value the contract would refuse goes as unknown, so one odd row never stops every Update.
const atLeast = (floor: number, value: number | null) =>
  value !== null && value >= floor ? value : null
const aboveZero = (value: number | null) =>
  value !== null && value > 0 ? value : null

// An older app sends no zone, and a refused one keeps the last good zone, so neither stops the Update.
const keepSentTimeZone = async (
  scope: AthleteScope,
  sent: string | undefined
) => (sent === undefined ? 'not sent' : keepTimeZone(scope, sent))

const DAY_MS = 86_400_000

/*
 * When an Update notices Insights: now, or locally, for the app's end-to-end
 * flows, as many days ahead as the phone's TEST_DAYS_AHEAD_HEADER asks, so a
 * flow can reach what only time brings, such as the end of a race's recovery.
 */
const noticedAt = (
  environment: string | undefined,
  daysAhead: string | undefined
): Date | undefined => {
  const days = Number(daysAhead)
  return environment === 'local' && Number.isInteger(days) && days > 0
    ? new Date(Date.now() + days * DAY_MS)
    : undefined
}

// One page of an Update: what changed for the signed-in Athlete after the cursor, and the Import as it stands.
v1.get('/updates', updatesBudget, async (c) => {
  const after = decodeCursor(c.req.query('cursor'))
  if (!after.ok) return c.json({ error: 'invalid cursor' }, 400)
  // Only a phone that keeps Coach turns asks for them; any other keeps its place among them, so it gets them all once it does.
  const wantsCoachTurns = c.req.query('coachTurns') === '1'
  const {
    stored,
    imported,
    thresholds,
    goalEvents,
    availability,
    chosenSports,
    coachSettings,
    consents,
    interruptions,
    seasonPlans,
    notPlanned,
    deliveries,
    missedWorkouts,
    proposals,
    painReports,
    workoutOptions,
    raceWeeks,
    forecasts,
    thresholdHistory,
    thresholdProposals,
    insights,
    races,
    weeklyReview,
    readiness,
    coachTurns,
    conversations,
    workoutReviews,
    exerciseChanges,
    exerciseList,
    exerciseMarks,
    athleteId,
    timeZone,
  } = await asSignedInAthlete(c, async (scope) => {
    const plans = await seasonPlansOf(scope)
    // Hevy's webhook says only when a workout is saved, so the phone asking is when a changed or deleted one is looked for.
    await askForHevyWorkouts(scope, new Date())
    const keptZone = await keepSentTimeZone(
      scope,
      c.req.header(TIME_ZONE_HEADER)
    )
    // Intervals.icu sends no webhook when a watch syncs a night, so the phone asking is when this morning's is looked for.
    await askForMorningWellness(
      scope,
      new Date(),
      keptZone === 'not sent' || keptZone === 'refused'
        ? undefined
        : c.req.header(TIME_ZONE_HEADER)
    )
    const page = await activityChangesAfter(
      scope,
      after.position,
      UPDATE_PAGE_SIZE
    )
    const held = await thresholdsOf(scope)
    const turns = wantsCoachTurns
      ? await coachTurnsSettledAfter(scope, after.coach, COACH_TURNS_PER_PAGE)
      : null
    const goals = await goalEventsOf(scope)
    // Coach turns page too, so the last page is the one with nothing more of either.
    const last = !page.hasMore && !(turns?.hasMore ?? false)
    // Checking every option costs CPU, so only an Update's last page carries them, and Race Weeks only when one may be near.
    const worked = last
      ? await lastPageOf(scope, {
          raceWeeks: raceWeekNear(goals, new Date()),
        })
      : null
    // Worked out again on the last page, after the zone is kept, so an Activity or night that arrived since counts.
    const ready = last
      ? await readinessToday(scope, {
          now: new Date(),
          // The zone just kept, which saves reading it again.
          timeZone:
            keptZone === 'not sent' || keptZone === 'refused'
              ? undefined
              : knownTimeZone(c.req.header(TIME_ZONE_HEADER) ?? ''),
          // Opening the app in front decides today's Check-in when the night has not; a background Update waits for the night.
          deciding:
            c.req.query(FOREGROUND_PARAMETER) === '1'
              ? 'app-opened'
              : 'night-arrived',
        })
      : null
    // Before the Proposals are read, so an easier day or a Threshold Test offered or withdrawn now goes in this Update.
    if (ready !== null) await offerEasierDay(scope, ready.stored.readiness)
    if (last)
      await offerThresholdTests(
        scope,
        ready?.stored.readiness.judgement ?? null
      )
    const waiting = await proposalsOf(scope)
    // Only the last page, as for Race Weeks, so an Import's quick Updates stay small.
    const forecastsNow = last ? await forecastsOf(scope) : null
    // Evidence still arrives while an Import runs, so only the last page carries them.
    const likelyThresholds = page.hasMore
      ? null
      : await thresholdProposalsOf(scope, {
          thresholds: held,
          currentPlan: plans.current?.plan ?? null,
        })
    // After the easier day, so an Insight can point at it, and from what this Update read.
    if (last)
      await noticeInsights(
        scope,
        {
          forecasts: forecastsNow ?? [],
          proposals: waiting.map(({ proposal }) => proposal),
          thresholdProposals: likelyThresholds ?? [],
          plan: plans.current?.plan ?? null,
        },
        noticedAt(c.env.ENVIRONMENT, c.req.header(TEST_DAYS_AHEAD_HEADER))
      )
    const review = last
      ? await weeklyReviewOf(scope, {
          forecasts: forecastsNow ?? [],
          waiting,
          plan: plans.current?.plan ?? null,
        })
      : null
    return {
      readiness: ready,
      timeZone: keptZone,
      athleteId: scope.athleteId,
      stored: page,
      imported: await intervalsImportOf(scope),
      thresholds: held,
      coachTurns: turns,
      goalEvents: goals,
      availability: await availabilityOf(scope),
      chosenSports: await chosenSportsOf(scope),
      coachSettings: await storedCoachSettingsOf(scope),
      consents: await consentsOf(scope),
      interruptions: await interruptionsOf(scope),
      seasonPlans: plans,
      notPlanned: await notPlannedOf(scope),
      deliveries: await workoutDeliveriesOf(scope),
      // Only the current plan's, the days the phone shows, so the list never outgrows one season.
      missedWorkouts:
        plans.current === null
          ? []
          : await missedWorkoutsOf(scope, plans.current.plan.startsOn),
      proposals: waiting,
      painReports: await recentPainReportsOf(scope),
      workoutOptions: worked?.workoutOptions ?? null,
      raceWeeks: worked?.raceWeeks ?? null,
      forecasts: forecastsNow,
      // Only the last page, as for Forecasts, so an Import's quick Updates stay small.
      thresholdHistory: last ? await thresholdHistoryOf(scope) : null,
      thresholdProposals: likelyThresholds,
      insights: last ? await insightsOf(scope) : null,
      // Only the last page, as for Insights, from the race recaps of the last six weeks, passed ones too.
      races: last ? await raceRecapsOf(scope) : null,
      // Only the last page, as for Insights, with the smaller Wins of the Week it looks back on.
      weeklyReview: last
        ? weeklyReviewForPhone(
            review,
            review === null
              ? []
              : await smallerWinsOfWeek(scope, review.week.weekOf)
          )
        : undefined,
      // A whole list, so only the last page carries it, and only to a phone that keeps the turns it is about.
      conversations:
        last && wantsCoachTurns ? await conversationsOf(scope) : null,
      // As for Conversations, since the turns carry the Workout Reviews themselves.
      workoutReviews:
        last && wantsCoachTurns ? await workoutReviewsOf(scope) : null,
      exerciseChanges: await exerciseChangesOf(scope),
      exerciseMarks: await exerciseMarksOf(scope),
      // Large, so only on the last page, and only when the phone's copy is older.
      exerciseList: last ? await exerciseListOf(scope) : undefined,
    }
  })
  // Never the zone itself, which says roughly where the Athlete is.
  if (timeZone === 'refused')
    log({
      service: SERVICE,
      event: 'time zone refused',
      route: c.req.routePath,
    })
  return c.json(
    UpdatePage.parse({
      activities: {
        changed: stored.changed.map((activity) => ({
          id: activity.id,
          sport: activity.sport,
          name: activity.name,
          startedAt: activity.startedAt.toISOString(),
          durationSeconds: activity.durationSeconds,
          distanceMeters: atLeast(0, activity.distanceMeters),
          trainingLoad: atLeast(0, activity.trainingLoad),
          averageHeartRate: aboveZero(activity.averageHeartRate),
          averagePower: aboveZero(activity.averagePower),
          elevationGainMeters: atLeast(0, activity.elevationGainMeters ?? null),
          provider: activity.provider,
          deviceName: activity.deviceName ?? null,
          best20MinutePower: aboveZero(activity.best20MinutePower),
          paceByHeartRate: activity.paceByHeartRate,
          timeInZones: activity.timeInZones?.zones ?? null,
          bestEfforts: activity.bestEfforts,
          powerCurve: activity.powerCurve,
          bestsHidden: activity.bestsHidden,
          hiddenEfforts: activity.hiddenEfforts,
          exercises: activity.exercises,
          effort: activity.effort,
          match: activity.match,
          question: activity.question,
        })),
        removed: stored.removed,
      },
      thresholds: thresholdsForPhone(thresholds),
      goalEvents,
      availability: availability ?? null,
      chosenSports:
        chosenSports === undefined
          ? null
          : {
              sports: [...chosenSports.sports],
              strengthFocus: chosenSports.strengthFocus,
            },
      coachSettings: coachSettings ?? null,
      consents,
      // Field by field, so nothing but type, dates, restriction and easing back in leaves for the phone.
      interruptions: interruptions.map(
        ({ id, type, startsOn, endsOn, restriction, easeBack }) => ({
          id,
          type,
          startsOn,
          endsOn,
          restriction,
          easeBack,
        })
      ),
      // Left out while the phone holds these Versions in the newest format both know, so an Import's quick Updates stay small.
      seasonPlans:
        c.req.query('seasonPlans') ===
          heldSeasonPlans(
            seasonPlans.current?.id ?? null,
            seasonPlans.draft?.id ?? null
          ) && holdsFormat(c.req.query())
          ? undefined
          : seasonPlansForPhone(seasonPlans, athleteId),
      notPlanned: notPlannedForPhone(notPlanned),
      deliveries: deliveries.map((delivery) => ({
        ...delivery,
        updatedAt: delivery.updatedAt.toISOString(),
      })),
      missedWorkouts: missedWorkouts.map(({ workoutId, date, reasons }) => ({
        workoutId,
        date,
        ...(reasons.length === 0 ? {} : { reasons: [...reasons] }),
      })),
      proposals: proposalsForPhone(proposals, athleteId),
      // Field by field, so nothing but the closed choices and the day leaves for the phone.
      painReports: painReports.map(
        ({ id, reportedOn, area, severity, changesMovement }) => ({
          id,
          reportedOn,
          area,
          severity,
          changesMovement,
        })
      ),
      ...(workoutOptions === null
        ? {}
        : {
            workoutOptions: workoutOptionsForPhone(workoutOptions, athleteId),
          }),
      ...(raceWeeks === null
        ? {}
        : { raceWeeks: raceWeeksForPhone(raceWeeks, athleteId) }),
      ...(forecasts === null
        ? {}
        : { forecasts: forecastsForPhone(forecasts) }),
      ...(thresholdHistory === null
        ? {}
        : {
            thresholdHistory: thresholdHistory.map((change) => ({
              ...change,
              setAt: change.setAt.toISOString(),
            })),
          }),
      ...(insights === null ? {} : { insights: insightsForPhone(insights) }),
      ...(races === null ? {} : { races: racesForPhone(races) }),
      ...(weeklyReview === undefined ? {} : { weeklyReview }),
      ...(thresholdProposals === null
        ? {}
        : {
            thresholdProposals: thresholdProposalsForPhone(
              thresholdProposals,
              athleteId
            ),
          }),
      ...(readiness === null
        ? {}
        : {
            readiness: {
              ...readiness.stored.readiness,
              workedOutAt: readiness.stored.workedOutAt.toISOString(),
            },
            wellness: readiness.week.map(({ day, values }) => ({
              day,
              values: values.map(({ measure, value, plausible, provider }) => ({
                measure,
                value,
                plausible,
                provider,
              })),
            })),
            // A day asked nothing sends none.
            checkIn:
              readiness.checkIn === undefined ||
              readiness.checkIn.questions.length === 0
                ? null
                : readiness.checkIn,
          }),
      exerciseChanges: exerciseChangesForPhone(exerciseChanges),
      exerciseMarks: exerciseMarks
        .slice(0, MOST_EXERCISE_MARKS)
        .map(
          ({
            hevyTemplateId,
            mark,
            title,
            primaryMuscleGroup,
            equipment,
            markedAt,
          }) => ({
            hevyTemplateId,
            mark,
            title: title.slice(0, 200),
            primaryMuscleGroup,
            equipment,
            markedAt: markedAt.toISOString(),
          })
        ),
      ...(exerciseList === undefined ||
      (exerciseList !== null &&
        c.req.query(EXERCISE_LIST_PARAMETER) ===
          exerciseList.readAt.toISOString())
        ? {}
        : {
            exerciseList:
              exerciseList === null
                ? null
                : {
                    readAt: exerciseList.readAt.toISOString(),
                    exercises: exerciseList.exercises.slice(
                      0,
                      MOST_LISTED_EXERCISES
                    ),
                  },
          }),
      ...(coachTurns === null ? {} : { coachTurns: coachTurns.turns }),
      ...(conversations === null
        ? {}
        : {
            conversations: conversations.map(
              ({ id, pinnedAt, archivedAt, deletedAt }) => ({
                id,
                pinnedAt: pinnedAt?.toISOString() ?? null,
                archivedAt: archivedAt?.toISOString() ?? null,
                deletedAt: deletedAt?.toISOString() ?? null,
              })
            ),
          }),
      ...(workoutReviews === null
        ? {}
        : {
            workoutReviews: workoutReviews.map(
              ({ activityId, readAt, dismissedAt }) => ({
                activityId,
                readAt: readAt?.toISOString() ?? null,
                dismissedAt: dismissedAt?.toISOString() ?? null,
              })
            ),
          }),
      cursor: encodeCursor({
        position: stored.position,
        coach: coachTurns === null ? after.coach : coachTurns.position,
      }),
      hasMore: stored.hasMore || (coachTurns?.hasMore ?? false),
      import: progressOf(imported),
    })
  )
})

// The signed-in Athlete's Commands, in order, each in its own transaction, as @repo/contracts describes.
v1.post('/commands', commandsBudget, async (c) => {
  const batch = CommandBatch.safeParse(await c.req.json().catch(() => null))
  if (!batch.success) return c.json({ error: 'invalid commands' }, 400)
  const { commands } = batch.data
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
      // The app asks for a Draft only with a tap, and never while one is on its way, so 3 a minute leaves room after a refusal.
      handlers: commandHandlersFor(c.env.ENVIRONMENT, draftsBudgetOf(c)),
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
})

/*
 * Explores a what-if on a copy of the signed-in Athlete's Season Plan and
 * compares it with the plan as it is. It only reads, so the Season Plan and
 * the watch stay as they were; `proposeScenario` makes one a Proposal.
 */
v1.post('/scenarios', scenariosBudget, async (c) => {
  const body = ExploreScenario.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'invalid scenario' }, 400)
  const explored = await asSignedInAthlete(c, (athlete) =>
    exploreScenario(athlete, body.data.change)
  )
  return c.json(scenarioForPhone(explored))
})

// Anthropic's error body, { type: 'error', error: { type, message } }, as the AI Gateway passes it on.
const refusalOf = (body: unknown): string => {
  const inner =
    typeof body === 'object' && body !== null && 'error' in body
      ? body.error
      : undefined
  const message =
    typeof inner === 'object' && inner !== null && 'message' in inner
      ? inner.message
      : undefined
  return typeof message === 'string' ? message.slice(0, 300) : 'no message'
}

const reportCoachFault = (error: unknown, pattern: string) => {
  log({
    service: SERVICE,
    event: 'coach failed',
    // The tool goes in a field of its own, so the cause keeps every layer errorIdentity names.
    ...(error instanceof ToolFailed
      ? { tool: error.tool, reason: errorIdentity(error.cause) }
      : { reason: errorIdentity(error) }),
    // The model's own words for a request it refused, which name a part of the request, such as messages.5.content.1, never what the Athlete wrote.
    ...(error instanceof BadRequestError
      ? { refusal: refusalOf(error.error) }
      : {}),
  })
  Sentry.captureException(error, {
    contexts: { [ROUTE_CONTEXT]: { pattern } },
  })
}

/*
 * One message to the Coach, answered as a stream of server-sent events, each
 * a CoachEvent, as @repo/contracts describes. Every read and write takes a
 * connection and a short transaction of its own as the signed-in Athlete, so
 * none is held while the model thinks.
 */
v1.post('/coach/messages', coachRequestsBudget, async (c) => {
  const message = AskCoach.safeParse(await c.req.json().catch(() => null))
  if (!message.success) return c.json({ error: 'invalid message' }, 400)
  // Nothing reaches Anthropic until the Athlete turned the Coach on.
  if (!(await asSignedInAthlete(c, agreedToCoach)))
    return c.json({ error: 'coach off' }, 403)
  const takesTurn = await callsTheModel(
    (work) => asSignedInAthlete(c, work),
    message.data.id
  )
  // Each message can call the model several times, so 10 a minute is a chat's pace; waiting on one already asked spends none of it.
  if (takesTurn && !(await spends(c, 'COACH_LIMIT')))
    return rateLimited(c, 'COACH_LIMIT')
  const pattern = c.req.routePath
  // Faults are caught inside, since streamSSE's own handler would send the error's message to the phone.
  return streamSSE(c, async (stream) => {
    let written = Promise.resolve()
    const emit = (event: CoachEvent) => {
      const data = JSON.stringify(CoachEvent.parse(event))
      written = written.then(() => stream.writeSSE({ event: event.type, data }))
    }
    let outcome: CoachEnding
    try {
      const answering = askCoach(
        (work) => asSignedInAthlete(c, work),
        {
          claude: claudeClient(
            {
              url: c.env.CLAUDE_URL,
              gatewayToken: c.env.AI_GATEWAY_TOKEN,
            },
            undefined,
            // The call is sent again without clearing, so the turn goes on, but every later one in the Conversation pays for it until this is fixed.
            () => {
              log({ service: SERVICE, event: 'coach clearing refused' })
              Sentry.captureException(new ClearingRefused(), {
                contexts: { [ROUTE_CONTEXT]: { pattern } },
              })
            }
          ),
          // Names no one: the alert says only that someone is close to their Spend Cap.
          nearCap: () => {
            log({ service: SERVICE, event: 'coach spend near cap' })
            Sentry.captureException(new SpendNearCap(), {
              contexts: { [ROUTE_CONTEXT]: { pattern } },
            })
          },
          // The paths of what was wrong, never the values, which the Athlete's words may have shaped.
          rejected: (tool, paths) =>
            log({
              service: SERVICE,
              event: 'coach tool input rejected',
              tool,
              reason: paths.join(', '),
            }),
          // Counts and the effort only, so a turn's cost shows without anything it said.
          used: ({ outcome: turnOutcome, ...use }) =>
            log({
              service: SERVICE,
              event: 'coach turn used',
              reason: turnOutcome,
              ...use,
            }),
          failed: (error) => reportCoachFault(error, pattern),
        },
        message.data,
        emit
      )
      // A phone that loses its signal mid-answer stops the request; this keeps the turn going for as long as Cloudflare allows after, so it can still settle.
      c.executionCtx.waitUntil(answering.catch(() => {}))
      outcome = await answering
    } catch (error) {
      reportCoachFault(error, pattern)
      emit({ type: 'done', outcome: 'failed' })
      outcome = 'failed'
    }
    await written
    // Once per turn: a request that waits on another's answer, or reads one kept, takes none.
    if (takesTurn)
      log({
        service: SERVICE,
        event: OBJECTIVE_EVENTS.coachAnswered,
        outcome,
        ...athleteFieldsOf(c),
      })
  })
})

v1.post('/noop', async (c) => {
  await asSignedInAthlete(c, (athlete) =>
    recordMessage(athlete, { type: 'noop', payload: {} })
  )
  return c.body(null, 202)
})

const providersSettings = (env: ApiEnv): ProvidersSettings => ({
  intervals: {
    url: env.INTERVALS_URL,
    clientId: env.INTERVALS_CLIENT_ID,
    clientSecret: env.INTERVALS_CLIENT_SECRET,
  },
  hevyUrl: env.HEVY_URL,
  hevyAuth: {
    authUrl: env.HEVY_AUTH_URL,
    clientId: env.HEVY_CLIENT_ID,
    clientSecret: env.HEVY_CLIENT_SECRET,
  },
  tokenKey: env.PROVIDER_TOKEN_KEY,
})

// Intervals.icu returns the browser here, so it is the address registered with it.
const RETURN_PATH = '/providers/intervals/return'

const redirectUriOf = (c: Context): string =>
  `${new URL(c.req.url).origin}${RETURN_PATH}`

// Hevy returns the browser here, so it is the redirect URI registered on TrainWise's Hevy app.
const HEVY_RETURN_PATH = '/providers/hevy/callback'

const hevyRedirectUriOf = (c: Context): string =>
  `${new URL(c.req.url).origin}${HEVY_RETURN_PATH}`

const statusOf = (connection: Connection | undefined): IntervalsConnection => {
  if (connection === undefined) return { status: 'not connected' }
  const connectedAt = connection.connectedAt.toISOString()
  return connection.lostAt === null
    ? { status: 'connected', connectedAt }
    : { status: 'lost', connectedAt, lostAt: connection.lostAt.toISOString() }
}

v1.get('/providers/intervals', async (c) =>
  c.json(statusOf(await asSignedInAthlete(c, intervalsConnectionOf)))
)

v1.post('/providers/intervals/authorize', intervalsBudget, async (c) => {
  const authorizeUrl = await asSignedInAthlete(c, (athlete) =>
    startConnectingIntervals(
      athlete,
      providersSettings(c.env),
      redirectUriOf(c)
    )
  )
  return c.json({ authorizeUrl })
})

v1.put('/providers/intervals', intervalsBudget, async (c) => {
  const request = ConnectIntervals.safeParse(
    await c.req.json().catch(() => null)
  )
  if (!request.success) return c.json({ error: 'invalid' }, 400)
  const connecting = await asSignedInAthlete(c, async (athlete) => {
    const connected = await finishConnectingIntervals(
      athlete,
      providersSettings(c.env),
      { ...request.data, redirectUri: redirectUriOf(c) }
    )
    return connected
  })
  if (connecting.outcome === 'connected')
    return c.json(statusOf(connecting.connection))
  return c.json(
    IntervalsRefusal.parse({ error: connecting.outcome }),
    connecting.outcome === 'unavailable' ? 502 : 409
  )
})

v1.delete('/providers/intervals', intervalsBudget, async (c) => {
  // Best effort: leaving TrainWise never waits on Intervals.icu, as revoking does not.
  const athleteId = await asSignedInAthlete(
    c,
    async (athlete) => athlete.athleteId
  )
  const clearing = await c.env.CALENDAR.clear(athleteId).catch(
    (): Clearing => ({ outcome: 'unavailable', retryAfterSeconds: 0 })
  )
  if (clearing.outcome !== 'cleared' && clearing.outcome !== 'not connected')
    log({
      service: SERVICE,
      event: 'intervals calendar not cleared',
      reason: clearing.outcome,
      route: c.req.routePath,
    })
  const disconnecting = await disconnectIntervals(
    (work) => asSignedInAthlete(c, work),
    providersSettings(c.env)
  )
  if (
    disconnecting.outcome === 'disconnected' &&
    disconnecting.revocation !== 'revoked'
  )
    log({
      service: SERVICE,
      event: 'intervals revocation skipped',
      reason:
        disconnecting.revocation === 'unopenable'
          ? 'token did not open'
          : 'intervals unavailable',
      route: c.req.routePath,
    })
  return c.json(statusOf(undefined))
})

v1.get('/providers/hevy', async (c) =>
  c.json(statusOf(await asSignedInAthlete(c, hevyConnectionOf)))
)

v1.post('/providers/hevy/authorize', intervalsBudget, async (c) => {
  const athleteId = await asSignedInAthlete(
    c,
    async (athlete) => athlete.athleteId
  )
  const authorizeUrl = await startConnectingHevy(
    (work) => asSignedInAthlete(c, work),
    providersSettings(c.env),
    athleteId,
    hevyRedirectUriOf(c)
  )
  return c.json(HevyAuthorization.parse({ authorizeUrl }))
})

// The tokens go only to Hevy and, sealed, to the database: never into a log line or a refusal.
v1.put('/providers/hevy', intervalsBudget, async (c) => {
  const request = ConnectHevy.safeParse(await c.req.json().catch(() => null))
  if (!request.success) return c.json({ error: 'invalid' }, 400)
  const athleteId = await asSignedInAthlete(
    c,
    async (athlete) => athlete.athleteId
  )
  const connecting = await finishConnectingHevy(
    (work) => asSignedInAthlete(c, work),
    providersSettings(c.env),
    athleteId,
    { ...request.data, redirectUri: hevyRedirectUriOf(c) }
  )
  if (connecting.outcome === 'connected')
    return c.json(statusOf(connecting.connection))
  log({
    service: SERVICE,
    event: 'hevy not connected',
    reason: connecting.outcome,
    route: c.req.routePath,
  })
  return c.json(
    HevyRefusal.parse({ error: connecting.outcome }),
    connecting.outcome === 'unavailable' ? 502 : 409
  )
})

v1.delete('/providers/hevy', intervalsBudget, async (c) => {
  const disconnecting = await disconnectHevy(
    (work) => asSignedInAthlete(c, work),
    providersSettings(c.env)
  )
  // Best effort: leaving never waits on Hevy, and an emptied routine is one the Athlete can delete.
  if (
    disconnecting.outcome === 'disconnected' &&
    disconnecting.clearing.outcome !== 'cleared'
  )
    log({
      service: SERVICE,
      event: 'hevy routines not cleared',
      reason: disconnecting.clearing.outcome,
      route: c.req.routePath,
    })
  return c.json(statusOf(undefined))
})

app.route('/v1', v1)

app.get(RETURN_PATH, (c) =>
  c.redirect(appReturnUrl(new URL(c.req.url).searchParams), 302)
)

app.get(HEVY_RETURN_PATH, (c) =>
  c.redirect(
    appReturnUrl(new URL(c.req.url).searchParams, HEVY_APP_RETURN_URL),
    302
  )
)

/*
 * Hevy's webhook, sent when a connected user saves a new workout. Only a body
 * signed with the client secret is taken. Hevy wants a 200 within 5 seconds
 * and sends again after 1, 5 and 15 minutes otherwise, so the jobs Worker
 * only records a read for each Athlete holding the account, named after the
 * workout so a repeat records nothing, and the reading waits in the queue.
 */
app.post('/providers/hevy/webhook', async (c) => {
  const raw = await c.req.text()
  if (
    !(await isFromHevy(
      raw,
      c.req.header('Hevy-Signature'),
      c.env.HEVY_CLIENT_SECRET
    ))
  ) {
    log({ service: SERVICE, event: 'webhook refused', route: c.req.routePath })
    return c.json({ error: 'unauthorized' }, 401)
  }
  const body = HevyWebhookBody.safeParse(
    (() => {
      try {
        return JSON.parse(raw) as unknown
      } catch {
        return null
      }
    })()
  )
  if (!body.success) return c.json({ error: 'invalid webhook' }, 400)
  if (body.data.type === 'workout.created')
    await c.env.WEBHOOKS.receiveHevy({
      userId: body.data.userId,
      workoutId: body.data.workoutId,
    })
  return c.json({ received: true })
})

/*
 * Intervals.icu's webhooks. Only one carrying the secret set on the app's
 * management page, compared in constant time, is taken. Intervals.icu sends
 * it as `secret` in the JSON body; the Authorization header is still read, as
 * the page also offers one.
 * Nothing here trusts who a webhook says it is about: the jobs Worker finds
 * every Athlete holding the account and records a message for each, and only
 * then is Intervals.icu answered, so a failure is sent again by Intervals.icu.
 */
app.post('/providers/intervals/webhook', async (c) => {
  const sent: unknown = await c.req.json().catch(() => null)
  const secret = c.env.INTERVALS_WEBHOOK_SECRET
  const [inBody, inHeader] = await Promise.all([
    isSharedSecret(IntervalsWebhookSecret.safeParse(sent).data?.secret, secret),
    isSharedSecret(c.req.header('Authorization'), secret),
  ])
  if (!inBody && !inHeader) {
    log({ service: SERVICE, event: 'webhook refused', route: c.req.routePath })
    return c.json({ error: 'unauthorized' }, 401)
  }
  const body = IntervalsWebhookBody.safeParse(sent)
  if (!body.success) return c.json({ error: 'invalid webhook' }, 400)
  const events = webhookEventsOf(body.data)
  const receiving = (async () => {
    // In groups, so one long webhook never makes one huge call or transaction.
    for (let at = 0; at < events.length; at += WEBHOOK_EVENTS_AT_ONCE)
      await receiveTwice(c, events.slice(at, at + WEBHOOK_EVENTS_AT_ONCE))
  })()
  // Intervals.icu hangs up after about 2 seconds, which waking Neon's compute can take; this keeps recording after it does.
  c.executionCtx.waitUntil(receiving.catch(() => {}))
  await receiving
  // A body, since Intervals.icu has sent an empty 204 again as if it failed.
  return c.json({ received: true })
})

/*
 * Hands the events to the jobs Worker, and once more if that fails, as when
 * Hyperdrive gives up after 15 seconds on reaching a compute still waking.
 * Repeating records nothing twice, since each message's ID comes from its event.
 */
const receiveTwice = (
  c: Context<{ Bindings: ApiEnv }>,
  events: readonly WebhookEvent[]
): Promise<number> =>
  c.env.WEBHOOKS.receive(events).catch((error: unknown) => {
    log({
      service: SERVICE,
      event: 'webhook not recorded, trying again',
      route: c.req.routePath,
      reason: errorIdentity(error),
    })
    Sentry.captureException(error, {
      level: 'warning',
      contexts: { [ROUTE_CONTEXT]: { pattern: 'intervals webhook' } },
    })
    return c.env.WEBHOOKS.receive(events)
  })

/*
 * Asks the jobs Worker to erase the account of a User deleted at Clerk, in
 * one transaction with finding their Athlete. The message is named after the
 * Athlete, so asking twice records it once.
 */
const askToErase = async (
  c: Context<{ Bindings: ApiEnv }>,
  userId: string
): Promise<'asked' | 'nothing to erase' | 'synthetic athlete'> => {
  const connection = await connect(databaseUrlOf(c.env), {
    relay: () => nudgeRelay(c),
  })
  try {
    return await connection.asUser(userId, async (user) => {
      const athlete = await athleteOfUser(user)
      if (athlete === undefined) return 'nothing to erase'
      if (athlete.synthetic) return 'synthetic athlete'
      await recordMessage(user.forAthlete(athlete.id), {
        type: 'erase account',
        payload: { userId },
        id: messageIdFor(`erase-account:${athlete.id}`),
      })
      return 'asked'
    })
  } finally {
    await connection.close()
  }
}

/*
 * Clerk's webhooks, through Svix: a User deleted outside the app, such as in
 * Clerk's dashboard, is erased as Delete my account erases one, without
 * deleting them at Clerk, which already has. The jobs Worker erases them from
 * the outbox, retrying while Intervals.icu is unavailable, so the webhook
 * answers once that is asked for, and a second delivery changes nothing.
 */
app.post('/webhooks/clerk', async (c) => {
  const webhook = await clerkWebhookOf(
    c.req.raw,
    c.env.CLERK_WEBHOOK_SIGNING_SECRET
  )
  if (webhook.outcome === 'misconfigured') {
    // Every webhook fails until someone sets the right secret, so it is reported, and Svix keeps trying.
    log({
      service: SERVICE,
      event: 'webhook failed',
      reason: 'secret malformed',
    })
    Sentry.captureException(new ClerkWebhookSecretMalformed(), {
      contexts: { [ROUTE_CONTEXT]: { pattern: c.req.routePath } },
    })
    return c.json({ error: 'internal' }, 500)
  }
  if (webhook.outcome === 'refused') {
    log({ service: SERVICE, event: 'webhook refused', route: c.req.routePath })
    return c.json({ error: 'unauthorized' }, 401)
  }
  if (webhook.outcome === 'ignored') return c.json({ received: true })
  const asked = await askToErase(c, webhook.userId)
  // A Synthetic Athlete is seeded for demos, so it is kept, as Delete my account keeps it.
  log({
    service: SERVICE,
    event: asked === 'asked' ? 'erasure asked' : 'erasure skipped',
    reason: asked === 'asked' ? 'clerk deleted' : asked,
  })
  return c.json({ received: true })
})

/*
 * Ready means the database answers, so a deploy or a local start that cannot
 * reach Postgres never reports healthy.
 */
app.get('/health', async (c) => {
  const connection = await connect(databaseUrlOf(c.env))
  try {
    await connection.ping()
  } finally {
    c.executionCtx.waitUntil(connection.close())
  }
  return c.json({ status: 'ok' })
})

app.onError((error, c) => {
  // A session still valid for a moment after its User was erased: refused, as a signed-out one is.
  if (error instanceof AccountErased) {
    log({ service: SERVICE, event: 'session refused', reason: 'erased' })
    return c.json({ error: 'unauthenticated' }, 401)
  }
  log({
    service: SERVICE,
    event: 'request failed',
    route: c.req.routePath,
    reason: errorIdentity(error),
  })
  Sentry.captureException(error, {
    contexts: { [ROUTE_CONTEXT]: { pattern: c.req.routePath } },
  })
  return c.json({ error: 'internal' }, 500)
})
