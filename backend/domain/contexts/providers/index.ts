import { LAST_LIFTED_WITHIN_DAYS } from '@repo/strength'
import { v7 as uuidv7 } from 'uuid'
import {
  agreedToHealthData,
  asRealAthlete,
  currentAthlete,
  type Thresholds,
  timeZoneOf,
  whyNoAccess,
  recordHistory,
} from '@/domain/contexts/athletes'
import type { LaunchSettings } from '@/domain/platform/launch'
import {
  currentSeasonPlanAsChangedOf,
  currentSeasonPlanOf,
  offerEasierDay,
  setExerciseMarksInUse,
} from '@/domain/contexts/planning'
import {
  activitiesToMeasure,
  liftedSince,
  numberWaitingActivities,
  recordActivityMeasures,
  workoutDoneOn,
  claimActivitiesOfUnknownAccount,
  recordActivitiesFrom,
  removeActivitiesFrom,
  removeActivitiesOfOtherAccounts,
  updatePositionOf,
} from '@/domain/contexts/training'
import {
  readinessToday,
  recordWellnessFrom,
  removeWellnessOfOtherAccounts,
  hasMeasure,
  type WellnessWindow,
} from '@/domain/contexts/wellness'
import { dayIn, knownTimeZone, recordedZone } from '@/domain/platform/time-zone'
import type { AthleteScope, JobsConnection } from '@/domain/db/connection'
import { lastRecordedOf, messageIdFor, recordMessage } from '@/domain/outbox'
import { type Copier, copied } from '@/domain/db/copier'
import { eraserOf } from '@/domain/db/eraser'
import {
  connections as connectionsTable,
  deliveries as deliveriesTable,
  deliveryLeases as deliveryLeasesTable,
  hevyExercises as hevyExercisesTable,
  hevyRoutines as hevyRoutinesTable,
  imports as importsTable,
} from './adapters/tables'
import { postgresExerciseList } from './adapters/exercise-list-postgres'
import {
  EXERCISE_LIST_FRESH_MS,
  type ExerciseSearch,
  type HevyExerciseTemplate,
  searchExerciseList,
} from './domain/exercise-list'
import { syncExerciseList } from './app/sync-exercise-list'
import { type HevySettings, httpHevy, httpHevyAuth } from './adapters/hevy'
import { postgresHevyRoutines } from './adapters/hevy-routines-postgres'
import {
  clearHevyRoutines,
  type ClearHevyPorts,
  type ClearingHevy,
  type ConnectHevyPorts,
  finishConnectingHevy as finishConnectingHevyWith,
  startConnectingHevy as startConnectingHevyWith,
} from './app/connect-hevy'
import { deliverHevyWorkouts } from './app/deliver-hevy'
import { syncHevyWorkouts } from './app/sync-hevy'
import type { AskHevyPorts } from './app/ask-hevy'
import {
  postgresAthletesDeliveries,
  postgresDeliveryLease,
} from './adapters/deliveries-postgres'
import { httpIntervalsCalendar } from './adapters/intervals-calendar'
import { deliverWorkouts, LEASE_MS } from './app/deliver-workouts'

import {
  type ConnectPorts,
  finishConnecting,
  startConnecting,
} from './app/connect'
import { disconnect } from './app/disconnect'
import {
  type ImportEnd,
  type RequestBudget,
  runImport,
  type Steps,
} from './app/import'
import type { AthletesConnections } from './app/ports'
import {
  type Connection,
  HEVY,
  INTERVALS,
  type Provider,
} from './domain/connection'
import type { Delivery } from './domain/delivery'
import {
  httpIntervals,
  httpRevoke,
  type IntervalsSettings,
} from './adapters/intervals'
import { type Revoking, revokeBeforeErasure } from './app/revoke'
import {
  type Revocation as KeptRevocation,
  revokeLater,
  type RevokingLater,
  sealRevocation,
} from './app/revoke-later'
import {
  holdConnecting,
  postgresRevocations,
  revokeAlone,
} from './adapters/revocations-postgres'
import { type Clearing, clearCalendar } from './app/clear-calendar'
import {
  httpIntervalsActivities,
  httpIntervalsMeasures,
} from './adapters/intervals-activities'
import {
  type BackgroundBudget,
  measureActivities,
} from './app/measure-activities'
import {
  failIfStalled,
  forgetImport,
  holdConnection,
  postgresAthletesImports,
  stalledImports,
} from './adapters/imports-postgres'
import type { AskIntervalsPorts } from './app/ask-intervals'
import {
  catchUpActivities,
  type SyncActivitiesPorts,
  syncActivity,
} from './app/sync-activities'
import { checkAccess, syncThresholds } from './app/sync-thresholds'
import {
  newestHistoryWindow,
  olderWindow,
  reachesBack,
  WELLNESS_HISTORY_YEARS,
  MORNING_WELLNESS_DAYS,
  RECENT_WELLNESS_DAYS,
  recentWindow,
  syncWellness,
  windowKey,
} from './app/sync-wellness'
import { httpIntervalsWellness } from './adapters/intervals-wellness'
import { workoutDeliveriesTo } from './queries/deliveries'
import { type WebhookEvent, webhookMessageName, workOf } from './domain/webhook'
import { athletesHoldingAccounts } from './queries/connected'
import { httpIntervalsAthlete } from './adapters/intervals-athlete'
import {
  postgresAthletesConnections,
  postgresHevyTokens,
} from './adapters/postgres'
import { webCryptoSecrets } from './adapters/secrets'
import { connectionOf } from './queries/connection'

export type { Connecting } from './app/connect'
export type { ClearingHevy, ConnectingHevy } from './app/connect-hevy'
export type { DeliveringToHevy } from './app/deliver-hevy'
export type { SyncingHevy } from './app/sync-hevy'
export type { SyncingExerciseList } from './app/sync-exercise-list'
export type {
  ExerciseSearch,
  HevyExerciseTemplate,
} from './domain/exercise-list'
export type { Disconnecting, Revocation } from './app/disconnect'
export type { CheckingAccess, SyncingThresholds } from './app/sync-thresholds'
export type {
  CatchingUp,
  SyncingActivities,
  WebhookCheck,
} from './app/sync-activities'
export type {
  BackgroundBudget,
  MeasuringActivities,
} from './app/measure-activities'
export type { SyncingWellness } from './app/sync-wellness'
export { windowOf as wellnessWindowOf } from './app/sync-wellness'
export type { DeliveringWorkouts } from './app/deliver-workouts'
export type {
  Delivery,
  DeliveryFailure,
  DeliveryStatus,
} from './domain/delivery'
export { HevyWebhookBody, isFromHevy } from './domain/hevy-webhook'
export {
  IntervalsWebhookBody,
  IntervalsWebhookSecret,
  type WebhookEvent,
  webhookEventsOf,
} from './domain/webhook'
export type { Revoking } from './app/revoke'
export { keepRevocation } from './adapters/revocations-postgres'
export type { Clearing } from './app/clear-calendar'
export {
  athletesConnectedToHevy,
  athletesConnectedToIntervals,
} from './queries/connected'
export type { WorkoutDelivery } from './queries/deliveries'
export {
  connectionStatesOf,
  deliveriesOf,
  type DeliveryStanding,
  intervalsImportStatusOf,
} from './queries/support'
export { type Connection, type Provider, PROVIDERS } from './domain/connection'
export type { IntervalsSettings } from './adapters/intervals'
export type { HevySettings } from './adapters/hevy'
export type { ImportEnd, RequestBudget, Steps } from './app/import'
export type { Import, ImportStatus } from './domain/import'
export {
  type BudgetState,
  EMPTY_BUDGET,
  INTERVALS_LIMITS,
  pacedBy,
  pause as pauseBudget,
  reserve as reserveRequest,
  backgroundRoomAt,
  reserveBackground as reserveBackgroundRequest,
  reserveWithin as reserveRequestWithin,
} from './domain/budget'
export { appReturnUrl, HEVY_APP_RETURN_URL } from './domain/approval'

export interface ProvidersSettings {
  readonly intervals: IntervalsSettings
  /** https://api.hevyapp.com deployed; a fake one in every test and, by default, locally. */
  readonly hevyUrl: string
  readonly hevyAuth: HevySettings
  /** 32 bytes as 64 hex characters, from the Worker's PROVIDER_TOKEN_KEY secret. */
  readonly tokenKey: string
}

/*
 * Asks for what a list of Activities never carries to be worked out, once
 * this transaction commits. Each is a message of its own, and a later one
 * covers every earlier one still waiting, so a burst costs one pass.
 */
export const askForMeasuring = async (
  athlete: AthleteScope,
  /** From messageIdFor, when asking again must record nothing new. */
  id?: string
): Promise<void> => {
  await recordMessage(athlete, {
    type: 'measure activities',
    payload: {},
    ...(id === undefined ? {} : { id }),
  })
}

/**
 * A message's payload asking for the Athlete's wellness of the days of
 * `window`, as `oldest/newest`, through the request budget's background lane
 * when nobody waits on it.
 */
export type WellnessAsked = {
  readonly window: string
  readonly background: boolean
  /** For the Import's history: the Connection it is for, as an ISO time, and how many years back this one is, from 0. */
  readonly connectedAt?: string
  readonly year?: number
}

const historyMessageId = (
  athleteId: string,
  connectedAt: string,
  year: number
) => messageIdFor(`wellness-history:${athleteId}:${connectedAt}:${year}`)

/** The last 14 days, on the lane an Athlete waits on, since Readiness reads them. */
const recentWellness = (now: Date): WellnessAsked => ({
  window: windowKey(recentWindow(now.getTime(), RECENT_WELLNESS_DAYS)),
  background: false,
})

/*
 * Asks for the Athlete's wellness to be brought in from Intervals.icu, once
 * this transaction commits. A later message for the same days covers every
 * earlier one still waiting, so a burst costs one request.
 */
const askForWellness = async (
  athlete: AthleteScope,
  payload: WellnessAsked,
  /** From messageIdFor, when asking again must record nothing new. */
  id?: string
): Promise<void> => {
  await recordMessage(athlete, {
    type: 'sync wellness',
    payload,
    ...(id === undefined ? {} : { id }),
  })
}

/** The nightly pass for one Athlete's wellness, once per `day`, so a missed morning read is caught. */
export const askForNightlyWellness = (
  athlete: AthleteScope,
  now: Date,
  day: string
) =>
  askForWellness(
    athlete,
    recentWellness(now),
    messageIdFor(`catch-up-wellness:${athlete.athleteId}:${day}`)
  )

const DAY_MS = 24 * 60 * 60 * 1000

/** How often an Update may ask for the morning's wellness: the phone asks for one far more often. */
export const MORNING_WELLNESS_EVERY_MS = 60 * 60 * 1000

/**
 * Asks for the last few days of the Athlete's wellness, as the phone asking
 * for an Update does, at most once per MORNING_WELLNESS_EVERY_MS and only
 * until today's sleep is in, in case the webhook for the night was lost.
 * Nothing is asked without a working Connection, or for an Athlete with no
 * sleep from the last 14 days, such as one whose device records none.
 */
export const askForMorningWellness = async (
  athlete: AthleteScope,
  now: Date,
  /** The zone the phone sent with this Update, when it is one, which saves reading the kept one. */
  sentZone: string | undefined
): Promise<void> => {
  const connection = await connectionOf(athlete, INTERVALS)
  if (connection === undefined || connection.lostAt !== null) return
  // Without a zone from the phone, UTC, so the day asked about is one a night can already have ended in.
  const zone =
    (sentZone === undefined ? undefined : knownTimeZone(sentZone)) ??
    (await timeZoneOf(athlete))
  const today = dayIn(now, recordedZone(zone))
  const sleep = (from: string) =>
    hasMeasure(athlete, {
      provider: INTERVALS,
      measure: 'sleep duration',
      from,
      to: today,
    })
  if (await sleep(today)) return
  const lately = new Date(Date.parse(today) - RECENT_WELLNESS_DAYS * DAY_MS)
    .toISOString()
    .slice(0, 10)
  // No sleep lately is an Import whose history is still to come, which reads today anyway, or a device that records none, which the nightly pass watches for.
  if (!(await sleep(lately))) return
  const hour = Math.floor(now.getTime() / MORNING_WELLNESS_EVERY_MS)
  await askForWellness(
    athlete,
    {
      window: windowKey(recentWindow(now.getTime(), MORNING_WELLNESS_DAYS)),
      background: false,
    },
    messageIdFor(`morning-wellness:${athlete.athleteId}:${hour}`)
  )
}

const sourceOf = (connection: {
  readonly provider: string
  readonly providerAthleteId: string
}) => ({ provider: connection.provider, account: connection.providerAthleteId })

// Another account's training is not the Athlete's any more, whether it was replaced now or disconnected before; the new one's Import or sync brings its own.
const removeOtherAccountsActivities = async (
  athlete: AthleteScope,
  replaced: Connection | undefined,
  connection: Connection
) => {
  // The last moment TrainWise knows which account sent an Activity stored before each kept its own.
  if (replaced !== undefined)
    await claimActivitiesOfUnknownAccount(athlete, sourceOf(replaced))
  await removeActivitiesOfOtherAccounts(athlete, sourceOf(connection))
  await removeWellnessOfOtherAccounts(athlete, sourceOf(connection))
}

// Each change of a Connection goes into the account's history with it.
const recordedConnections = (athlete: AthleteScope): AthletesConnections => {
  const connections = postgresAthletesConnections(athlete)
  return {
    ...connections,
    save: async (connection) => {
      await connections.save(connection)
      await recordHistory(athlete, [
        {
          kind: 'connection made',
          provider: connection.provider,
          happenedAt: connection.connectedAt,
        },
      ])
    },
    take: async (provider) => {
      const taken = await connections.take(provider)
      if (taken !== undefined)
        await recordHistory(athlete, [{ kind: 'connection removed', provider }])
      return taken
    },
    markLost: async (provider, connectedAt, at) => {
      if (await connections.markLost(provider, connectedAt, at))
        await recordHistory(athlete, [
          { kind: 'connection lost', provider, happenedAt: at },
        ])
    },
  }
}

/*
 * The Deliveries one run lists and saves, with each that newly arrived or
 * failed added to the account's history. Compared with what the run found,
 * since saving `sending` in between overwrites how the last one ended, so a
 * failure that every night repeats is recorded once.
 */
const recordedDeliveries = (provider: Provider) => {
  const before = new Map<string, Delivery>()
  const isNew = ({ key, status, failure, content }: Delivery): boolean => {
    const known = before.get(key)
    return (
      known?.status !== status ||
      known.failure !== failure ||
      (status === 'sent' && known.content !== content)
    )
  }
  return {
    list: async (athlete: AthleteScope): Promise<Delivery[]> => {
      const found = await postgresAthletesDeliveries(athlete, provider).list()
      for (const each of found) before.set(each.key, each)
      return found
    },
    save: async (
      athlete: AthleteScope,
      saved: readonly Delivery[]
    ): Promise<void> => {
      await postgresAthletesDeliveries(athlete, provider).save(saved)
      const ended = saved.filter(
        (each) => each.status !== 'sending' && isNew(each)
      )
      await recordHistory(
        athlete,
        ended.map(({ status, failure, date }) => ({
          kind: status === 'sent' ? 'delivery sent' : 'delivery failed',
          provider,
          failure,
          deliveryDate: date,
        }))
      )
      for (const each of ended) before.set(each.key, each)
    },
  }
}

/** A message's payload when an Athlete connects Intervals.icu, which starts the Import. */
export type IntervalsConnected = { readonly connectedAt: string }

// A new Connection starts its Import and asks for its Thresholds in the same transaction, so they commit together or not at all.
const startingImports = (athlete: AthleteScope): AthletesConnections => {
  const connections = recordedConnections(athlete)
  return {
    ...connections,
    save: async (connection) => {
      const replaced = await connections.find(connection.provider)
      await connections.save(connection)
      await removeOtherAccountsActivities(athlete, replaced, connection)
      // The old account's calendar is left as it is.
      if (
        replaced !== undefined &&
        replaced.providerAthleteId !== connection.providerAthleteId
      )
        await postgresAthletesDeliveries(
          athlete,
          connection.provider
        ).forgetAll()
      // A Synthetic Athlete's training is made up, so nothing is imported for one.
      if ((await currentAthlete(athlete)).synthetic) return
      // Nothing is read before the Athlete agrees to it; the nightly catch-up brings what they did once they have.
      if (!(await agreedToHealthData(athlete))) {
        await recordMessage(athlete, { type: 'deliver workouts', payload: {} })
        return
      }
      await postgresAthletesImports(athlete, INTERVALS).start(
        connection.connectedAt
      )
      const payload: IntervalsConnected = {
        connectedAt: connection.connectedAt.toISOString(),
      }
      await recordMessage(athlete, { type: 'intervals connected', payload })
      await recordMessage(athlete, { type: 'sync thresholds', payload: {} })
      await recordMessage(athlete, { type: 'deliver workouts', payload: {} })
    },
  }
}

const portsFor = async (
  athlete: AthleteScope,
  settings: ProvidersSettings
): Promise<ConnectPorts> => ({
  athleteId: athlete.athleteId,
  connections: startingImports(athlete),
  intervals: httpIntervals(settings.intervals),
  secrets: await webCryptoSecrets(settings.tokenKey),
  now: () => new Date(),
})

export const startConnectingIntervals = async (
  athlete: AthleteScope,
  settings: ProvidersSettings,
  redirectUri: string
) => startConnecting(await portsFor(athlete, settings), redirectUri)

export const finishConnectingIntervals = async (
  athlete: AthleteScope,
  settings: ProvidersSettings,
  request: {
    readonly code: string
    readonly state: string
    readonly redirectUri: string
  }
) => {
  await holdConnecting(athlete.tx)
  return finishConnecting(await portsFor(athlete, settings), request)
}

/** `asAthlete` runs its work in a transaction as the signed-in Athlete; revoking happens after it commits. */
export const disconnectIntervals = async (
  asAthlete: <T>(work: (athlete: AthleteScope) => Promise<T>) => Promise<T>,
  settings: ProvidersSettings
) =>
  disconnect({
    take: () =>
      asAthlete(async (athlete) => {
        // Waits for a page the Import is fetching, which holds the Connection, so its token is never used after this commits.
        const connection = await recordedConnections(athlete).take(INTERVALS)
        // Kept on its Activities, so connecting another account later removes them.
        if (connection !== undefined)
          await claimActivitiesOfUnknownAccount(athlete, sourceOf(connection))
        await forgetImport(athlete, INTERVALS)
        // The API cleared the events still to come first, best effort; any left are found again by their external IDs on reconnecting.
        await postgresAthletesDeliveries(athlete, INTERVALS).forgetAll()
        await postgresDeliveryLease(athlete, INTERVALS).forget()
        return { athleteId: athlete.athleteId, connection }
      }),
    intervals: httpIntervals(settings.intervals),
    secrets: await webCryptoSecrets(settings.tokenKey),
  })

export const intervalsConnectionOf = (athlete: AthleteScope) =>
  connectionOf(athlete, INTERVALS)

/** The Athlete's Import from Intervals.icu, or undefined when there is none. */
export const intervalsImportOf = (athlete: AthleteScope) =>
  postgresAthletesImports(athlete, INTERVALS).find()

export interface ImportSettings {
  /** https://intervals.icu deployed; a fake one in every test and, by default, locally. */
  readonly intervalsUrl: string
  /** https://api.hevyapp.com deployed; a fake one in every test and, by default, locally. */
  readonly hevyUrl: string
  /** Renews each Hevy access token, which lasts an hour, with the client secret. */
  readonly hevyAuth: HevySettings
  readonly tokenKey: string
}

/**
 * Runs the Import that connecting at `connectedAt` started, as a Workflow's
 * steps, acting for the Athlete as a request from them would. It stops
 * without fetching once that Connection is gone or replaced.
 */
export const importIntervalsHistory = async (
  run: {
    /** Opens a database connection for one step, since a Workflow may sleep for hours between steps. */
    readonly withConnection: <T>(
      use: (connection: JobsConnection) => Promise<T>
    ) => Promise<T>
    readonly athleteId: string
    readonly connectedAt: Date
    readonly steps: Steps
    readonly budget: RequestBudget
  },
  settings: ImportSettings
): Promise<ImportEnd> =>
  runImport(
    {
      steps: run.steps,
      budget: run.budget,
      intervals: httpIntervalsActivities(settings.intervalsUrl),
      secrets: await webCryptoSecrets(settings.tokenKey),
      asAthlete: (work) =>
        run.withConnection((connection) =>
          asRealAthlete(connection, run.athleteId, (athlete) =>
            work({
              athleteId: athlete.athleteId,
              holdConnection: async () =>
                (await agreedToHealthData(athlete))
                  ? holdConnection(athlete, INTERVALS)
                  : undefined,
              markLost: (connectedAt, at) =>
                recordedConnections(athlete).markLost(
                  INTERVALS,
                  connectedAt,
                  at
                ),
              imports: measuredOnceDone(
                athlete,
                postgresAthletesImports(athlete, INTERVALS),
                run.connectedAt
              ),
              record: (account, activities) =>
                recordActivitiesFrom(
                  athlete,
                  { provider: INTERVALS, account },
                  activities
                ),
            })
          )
        ),
      now: () => new Date(),
    },
    run.connectedAt
  )

/*
 * Measured, and wellness brought in, once the last page is in rather than page
 * by page, so neither shares the budget with the Import's Activities.
 */
const measuredOnceDone = (
  athlete: AthleteScope,
  imports: ReturnType<typeof postgresAthletesImports>,
  connectedAt: Date
): ReturnType<typeof postgresAthletesImports> => ({
  ...imports,
  advance: async (progress) => {
    await imports.advance(progress)
    if (progress.finishedAt === null) return
    await askForMeasuring(athlete)
    // The newest year first, on the background lane, since nobody waits on history; each year asks for the one before.
    const history = { connectedAt: connectedAt.toISOString(), year: 0 }
    await askForWellness(
      athlete,
      {
        window: windowKey(newestHistoryWindow(Date.now())),
        background: true,
        ...history,
      },
      historyMessageId(athlete.athleteId, history.connectedAt, 0)
    )
  },
})

/** An Import that has not counted a page in for this long has stopped for good, such as a Workflow that died. */
export const STALLED_AFTER_MS = 2 * 60 * 60 * 1000

/**
 * Calls every stalled Import failed, so no Athlete sees one running for
 * ever, and answers how many. It finds them across real Athletes as
 * trainwise_jobs, which only reads, then fails each as its Athlete.
 */
export const failStalledImports = async (
  connection: JobsConnection,
  now: Date
): Promise<number> => {
  const before = new Date(now.getTime() - STALLED_AFTER_MS)
  const stalled = await connection.acrossAthletes((tx) =>
    stalledImports(tx, before)
  )
  let failed = 0
  for (const { athleteId } of stalled)
    if (
      await asRealAthlete(connection, athleteId, (athlete) =>
        failIfStalled(athlete, INTERVALS, before, now)
      )
    )
      failed += 1
  return failed
}
// Without the Athlete's agreement to use their health data, nothing is read from a Provider, as if not connected.
const findIfAgreed =
  (connection: JobsConnection, athleteId: string) =>
  (provider: Parameters<AthletesConnections['find']>[0]) =>
    asRealAthlete(connection, athleteId, async (athlete) =>
      (await agreedToHealthData(athlete))
        ? recordedConnections(athlete).find(provider)
        : undefined
    )

// Each port is its own short transaction as the Athlete, so none is held open while Intervals.icu answers.
const askingPorts = async (
  connection: JobsConnection,
  athleteId: string,
  settings: ImportSettings,
  budget: RequestBudget
): Promise<AskIntervalsPorts> => ({
  athleteId,
  connections: {
    find: findIfAgreed(connection, athleteId),
    markLost: async (provider, connectedAt, at) => {
      await asRealAthlete(connection, athleteId, (athlete) =>
        recordedConnections(athlete).markLost(provider, connectedAt, at)
      )
    },
  },
  secrets: await webCryptoSecrets(settings.tokenKey),
  account: httpIntervalsAthlete(settings.intervalsUrl),
  budget,
  now: Date.now,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
})

/**
 * Copies a real Athlete's Thresholds and Zones from Intervals.icu. It reads
 * the token as the Athlete through asRealAthlete in a short transaction,
 * asks the request budget, asks Intervals.icu with no transaction open, then
 * has `mirror` write what it said. A Synthetic Athlete, whom asRealAthlete
 * never acts for, is never asked about. Connecting, the nightly run and
 * Intervals.icu's SPORT_SETTINGS_UPDATED webhook all end here.
 */
export const syncIntervalsThresholds = async (
  connection: JobsConnection,
  athleteId: string,
  settings: ImportSettings,
  budget: RequestBudget,
  mirror: (thresholds: Thresholds) => Promise<void>
) =>
  syncThresholds({
    ...(await askingPorts(connection, athleteId, settings, budget)),
    mirror,
  })

const syncingPorts = async (
  connection: JobsConnection,
  athleteId: string,
  settings: ImportSettings,
  budget: RequestBudget
): Promise<SyncActivitiesPorts> => ({
  ...(await askingPorts(connection, athleteId, settings, budget)),
  intervals: httpIntervalsActivities(settings.intervalsUrl),
  position: async () =>
    (await asRealAthlete(connection, athleteId, updatePositionOf)) ?? 0,
  write: async (connectedAt, { store, remove, notRemovedAfter }) => {
    await asRealAthlete(connection, athleteId, async (athlete) => {
      // Held, so a disconnect waits, and a Connection replaced since the fetch gets nothing from the old account.
      const held = await holdConnection(athlete, INTERVALS)
      if (held?.connectedAt.getTime() !== connectedAt.getTime()) return
      const stored = await recordActivitiesFrom(
        athlete,
        sourceOf(held),
        store,
        { notRemovedAfter }
      )
      if (stored > 0) await askForMeasuring(athlete)
      await removeActivitiesFrom(athlete, INTERVALS, remove)
      // Rows a Worker on older code left without a place reach the phone too.
      await numberWaitingActivities(athlete)
    })
  },
})

/**
 * Brings one of a real Athlete's Activities at Intervals.icu up to date, as
 * a webhook asks: stored, changed or removed, as their own token reads it.
 */
export const syncIntervalsActivity = async (
  connection: JobsConnection,
  athleteId: string,
  activityId: string,
  settings: ImportSettings,
  budget: RequestBudget
) =>
  syncActivity(
    await syncingPorts(connection, athleteId, settings, budget),
    activityId
  )

/**
 * Works out, for the newest of a real Athlete's Activities still waiting,
 * what a list never carries: climb, device, power curve, Best Efforts and
 * pace at each heart rate. Answers whether more wait, which another message
 * measures.
 */
export const measureIntervalsActivities = async (
  connection: JobsConnection,
  athleteId: string,
  settings: ImportSettings,
  budget: BackgroundBudget
) =>
  measureActivities({
    ...(await askingPorts(connection, athleteId, settings, budget)),
    budget,
    intervals: {
      ...httpIntervalsActivities(settings.intervalsUrl),
      ...httpIntervalsMeasures(settings.intervalsUrl),
    },
    // Nothing while an Import runs, which asks again once done, so the two never share the budget.
    toMeasure: async (limit) =>
      (await asRealAthlete(connection, athleteId, async (athlete) =>
        (await postgresAthletesImports(athlete, INTERVALS).find())?.status ===
        'running'
          ? []
          : activitiesToMeasure(athlete, INTERVALS, limit)
      )) ?? [],
    write: async (connectedAt, measured) => {
      await asRealAthlete(connection, athleteId, async (athlete) => {
        // Held, so a Connection replaced since the requests gets nothing from the old account.
        const held = await holdConnection(athlete, INTERVALS)
        if (held?.connectedAt.getTime() !== connectedAt.getTime()) return
        await recordActivityMeasures(athlete, INTERVALS, measured)
      })
    },
  })

/**
 * The nightly pass for one real Athlete: every recent Activity a webhook
 * missed, such as one that never came, and how many came after the last
 * webhook TrainWise received about anyone's Activity, which says webhooks stopped.
 */
export const catchUpIntervalsActivities = async (
  connection: JobsConnection,
  athleteId: string,
  settings: ImportSettings,
  budget: RequestBudget
) =>
  catchUpActivities({
    ...(await syncingPorts(connection, athleteId, settings, budget)),
    // Only a webhook records a sync activity message.
    lastActivityWebhookAt: () => lastRecordedOf(connection, 'sync activity'),
  })

/**
 * Brings a real Athlete's wellness of the days of `window` in from
 * Intervals.icu, in one request through the budget, and stores it through
 * `wellness` as their own token reads it. An easier day is offered only with
 * access.
 */
export const syncIntervalsWellness = async (
  connection: JobsConnection,
  athleteId: string,
  {
    window,
    history,
  }: {
    window: WellnessWindow
    history?: { readonly connectedAt: string; readonly year: number }
  },
  settings: ImportSettings,
  budget: RequestBudget,
  launch: LaunchSettings
) =>
  syncWellness(
    {
      ...(await askingPorts(connection, athleteId, settings, budget)),
      intervals: httpIntervalsWellness(settings.intervalsUrl),
      write: async (connectedAt, fetch, wellness) =>
        (await asRealAthlete(connection, athleteId, async (athlete) => {
          // Held, so a disconnect waits, and a Connection replaced since the fetch gets nothing from the old account.
          const held = await holdConnection(athlete, INTERVALS)
          if (held?.connectedAt.getTime() !== connectedAt.getTime())
            return { outcome: 'replaced' as const }
          // A year of an Import's history is for the Connection that Import was for, never one made since.
          if (
            history !== undefined &&
            history.connectedAt !== held.connectedAt.toISOString()
          )
            return { outcome: 'replaced' as const }
          const recorded = await recordWellnessFrom(
            athlete,
            sourceOf(held),
            fetch,
            wellness
          )
          // Readiness is stored as soon as the night moves it, so what reads it later finds today's.
          if (recorded.outcome === 'stored' && recorded.changed > 0) {
            const { stored } = await readinessToday(athlete, {
              now: new Date(),
              deciding: 'night-arrived',
            })
            if ((await whyNoAccess(athlete, launch)) === undefined)
              await offerEasierDay(athlete, stored.readiness)
          }
          if (
            recorded.outcome === 'stored' &&
            history !== undefined &&
            reachesBack(window, wellness) &&
            history.year + 1 < WELLNESS_HISTORY_YEARS
          ) {
            const year = history.year + 1
            await askForWellness(
              athlete,
              {
                window: windowKey(olderWindow(window)),
                background: true,
                connectedAt: history.connectedAt,
                year,
              },
              historyMessageId(athleteId, history.connectedAt, year)
            )
          }
          return recorded
        })) ?? { outcome: 'replaced' },
    },
    window
  )

/**
 * Checks a real Athlete's Connection still works, as Intervals.icu's
 * APP_SCOPE_CHANGED webhook asks, with one budgeted read of their account;
 * only a refusal marks it lost.
 */
export const checkIntervalsAccess = async (
  connection: JobsConnection,
  athleteId: string,
  settings: ImportSettings,
  budget: RequestBudget
) => checkAccess(await askingPorts(connection, athleteId, settings, budget))

/** Webhook events received, recorded and handed on in groups of at most this many. */
export const WEBHOOK_EVENTS_AT_ONCE = 500

/**
 * Records what each event of an Intervals.icu webhook asks, once per real
 * Athlete holding the account it names, as found in TrainWise's own
 * Connections and never taken from the webhook. Answers how many messages it
 * recorded; an event repeated by Intervals.icu records nothing new.
 */
export const receiveIntervalsWebhook = async (
  connection: JobsConnection,
  events: readonly WebhookEvent[]
): Promise<number> => {
  const asked = events.flatMap((event) => {
    const work = workOf(event)
    return work === undefined ? [] : [{ event, work }]
  })
  const holders = await connection.acrossAthletes((tx) =>
    athletesHoldingAccounts(
      tx,
      INTERVALS,
      asked.map(({ event }) => event.providerAthleteId)
    )
  )
  let recorded = 0
  for (const { event, work } of asked)
    for (const athleteId of holders.get(event.providerAthleteId) ?? []) {
      const added = await asRealAthlete(connection, athleteId, (athlete) =>
        recordMessage(
          { ...athlete, relayAfterCommit: () => {} },
          {
            type: work.type,
            payload:
              work.type === 'sync activity'
                ? {
                    activityId: work.activityId,
                    // When Intervals.icu says it happened, so how long the Activity took to arrive can be measured.
                    ...(event.timestamp === null
                      ? {}
                      : { happenedAt: event.timestamp }),
                  }
                : work.type === 'sync wellness'
                  ? recentWellness(new Date())
                  : {},
            id: messageIdFor(webhookMessageName(athleteId, event)),
          }
        )
      )
      if (added === true) recorded += 1
    }
  return recorded
}

/** What Hevy's webhook says: a connected user saved a new workout. */
export interface HevyWorkoutSaved {
  readonly userId: string
  readonly workoutId: string
}

/**
 * Asks for the Hevy workouts of every real Athlete holding the account a
 * webhook names to be read, as found in TrainWise's own Connections. The
 * message is named after the workout, so Hevy sending it again records
 * nothing new. Answers how many it recorded.
 */
export const receiveHevyWebhook = async (
  connection: JobsConnection,
  saved: HevyWorkoutSaved
): Promise<number> => {
  const holders = await connection.acrossAthletes((tx) =>
    athletesHoldingAccounts(tx, HEVY, [saved.userId])
  )
  let recorded = 0
  for (const athleteId of holders.get(saved.userId) ?? []) {
    const added = await asRealAthlete(connection, athleteId, (athlete) =>
      recordMessage(
        { ...athlete, relayAfterCommit: () => {} },
        {
          type: 'sync hevy workouts',
          payload: NO_PAYLOAD,
          id: messageIdFor(`hevy-webhook:${athleteId}:${saved.workoutId}`),
        }
      )
    )
    if (added === true) recorded += 1
  }
  return recorded
}

/**
 * Revokes a real Athlete's Intervals.icu token before their account is
 * erased, reading it as them through asRealAthlete in a short transaction.
 */
export const revokeIntervalsBeforeErasure = async (
  connection: JobsConnection,
  athleteId: string,
  settings: ImportSettings,
  budget: RequestBudget
): Promise<Revoking> => {
  // An event left behind keeps the token too, so both are done later.
  const cleared = await clearIntervalsCalendar(
    connection,
    athleteId,
    settings,
    budget
  )
  if (cleared.outcome === 'unavailable') return { outcome: 'later' }
  return revokeBeforeErasure({
    athleteId,
    connections: {
      find: (provider) =>
        asRealAthlete(connection, athleteId, (athlete) =>
          recordedConnections(athlete).find(provider)
        ),
    },
    alone: revokeAlone(connection, athleteId),
    intervals: { revoke: httpRevoke(settings.intervalsUrl) },
    secrets: await webCryptoSecrets(settings.tokenKey),
    budget,
    now: Date.now,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  })
}

/**
 * Seals what revoking the token later needs, in the erasing transaction and as
 * the Athlete, whose rows it reads; undefined when nothing is left to revoke.
 */
export const revocationOf = async (
  athlete: AthleteScope,
  settings: ImportSettings
): Promise<KeptRevocation | undefined> =>
  sealRevocation({
    athleteId: athlete.athleteId,
    connections: recordedConnections(athlete),
    deliveries: postgresAthletesDeliveries(athlete, INTERVALS).list,
    secrets: await webCryptoSecrets(settings.tokenKey),
    // Random, unlike a UUIDv7, so it says nothing about when.
    newId: () => crypto.randomUUID(),
    now: Date.now,
  })

/** Forgets every token kept for 30 days, whatever else fails, and answers how many. */
export const giveUpKeptTokens = (connection: JobsConnection) =>
  postgresRevocations(connection).giveUp()

/** Ends at Intervals.icu the connections of Athletes erased before their token could be revoked, in the hourly run due `at`. */
export const revokeKeptTokens = async (
  connection: JobsConnection,
  settings: ImportSettings,
  budget: RequestBudget,
  at: Date
): Promise<RevokingLater> => {
  const { startPass, forget } = postgresRevocations(connection)
  const kept = await startPass()
  if (kept.length === 0) return { ended: 0, left: 0, unopenable: 0 }
  return revokeLater({
    kept,
    forget,
    alone: revokeAlone(connection),
    intervals: { revoke: httpRevoke(settings.intervalsUrl) },
    calendar: httpIntervalsCalendar(settings.intervalsUrl),
    secrets: await webCryptoSecrets(settings.tokenKey),
    budget,
    at: at.getTime(),
    now: Date.now,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  })
}

/** Deletes TrainWise's events of the days still to come from a real Athlete's Intervals.icu calendar, through the budget, before their token goes. */
export const clearIntervalsCalendar = async (
  connection: JobsConnection,
  athleteId: string,
  settings: ImportSettings,
  budget: RequestBudget
): Promise<Clearing> => {
  const asAthlete = <T>(work: (athlete: AthleteScope) => Promise<T>) =>
    asRealAthlete(connection, athleteId, work)
  return clearCalendar({
    athleteId,
    claim: async (leaseId) =>
      (await asAthlete((athlete) =>
        postgresDeliveryLease(athlete, INTERVALS).claim(leaseId, LEASE_MS)
      )) ?? { outcome: 'not connected' },
    deliveries: async () =>
      (await asAthlete((athlete) =>
        postgresAthletesDeliveries(athlete, INTERVALS).list()
      )) ?? [],
    forget: async (keys) => {
      await asAthlete((athlete) =>
        postgresAthletesDeliveries(athlete, INTERVALS).forget(keys)
      )
    },
    timeZone: async () => (await asAthlete(timeZoneOf)) ?? null,
    doneOn: async (day) =>
      (await asAthlete((athlete) => workoutDoneOn(athlete, day))) === true,
    connections: {
      find: (provider) =>
        asAthlete((athlete) => recordedConnections(athlete).find(provider)),
    },
    secrets: await webCryptoSecrets(settings.tokenKey),
    calendar: httpIntervalsCalendar(settings.intervalsUrl),
    budget,
    now: Date.now,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  })
}

/** Sends a real Athlete's approved Workouts of the next seven days to their Intervals.icu calendar, acting only through asRealAthlete. */
export const deliverIntervalsWorkouts = async (
  connection: JobsConnection,
  athleteId: string,
  settings: ImportSettings,
  budget: RequestBudget
) => {
  const asAthlete = <T>(work: (athlete: AthleteScope) => Promise<T>) =>
    asRealAthlete(connection, athleteId, work)
  const ports = await askingPorts(connection, athleteId, settings, budget)
  const delivered = recordedDeliveries(INTERVALS)
  return deliverWorkouts({
    ...ports,
    // Sending the plan reads nothing of the Athlete's, so it goes on before they agree.
    connections: {
      ...ports.connections,
      find: (provider) =>
        asAthlete((athlete) => recordedConnections(athlete).find(provider)),
    },
    calendar: httpIntervalsCalendar(settings.intervalsUrl),
    newLeaseId: () => uuidv7(),
    claim: async (leaseId) =>
      (await asAthlete((athlete) =>
        postgresDeliveryLease(athlete, INTERVALS).claim(leaseId, LEASE_MS)
      )) ?? { outcome: 'not connected' },
    read: async () =>
      (await asAthlete(async (athlete) => {
        const current = await currentSeasonPlanOf(athlete)
        return {
          approved:
            current === null
              ? null
              : {
                  versionId: current.id,
                  plan: current.plan,
                  goalEvents: current.input.goalEvents,
                },
          deliveries: await delivered.list(athlete),
          timeZone: await timeZoneOf(athlete),
        }
      })) ?? { approved: null, deliveries: [], timeZone: null },
    doneOn: async (day) =>
      (await asAthlete((athlete) => workoutDoneOn(athlete, day))) === true,
    mark: async (lease, marked) =>
      (await asAthlete(async (athlete) => {
        // Nothing is written for a run another has taken over, or for a Connection gone meanwhile.
        if (
          (await postgresDeliveryLease(athlete, INTERVALS).holds(lease)) !==
          'held'
        )
          return false
        await delivered.save(athlete, marked)
        return true
      })) === true,
    settle: async (lease, versionId, { sent, forgotten }) =>
      (await asAthlete(async (athlete) => {
        const deliveries = postgresAthletesDeliveries(athlete, INTERVALS)
        const holds = await postgresDeliveryLease(athlete, INTERVALS).holds(
          lease
        )
        // A disconnect forgot the Deliveries, and nothing may put them back.
        if (holds === 'gone') return false
        if (holds === 'held') {
          await delivered.save(athlete, sent)
          await deliveries.forget(forgotten)
        } else
          // Another run may have stored these after this one's request landed, so they are sent again.
          await deliveries.save(
            sent.map((each) => ({ ...each, status: 'sending', content: null }))
          )
        // Approved while this one was sending, or sent by another run meanwhile: ask again.
        if (
          holds === 'lost' ||
          ((await currentSeasonPlanOf(athlete))?.id ?? null) !== versionId
        )
          await recordMessage(athlete, {
            type: 'deliver workouts',
            payload: {},
          })
        return holds === 'held'
      })) === true,
    release: async (lease) => {
      await asAthlete((athlete) =>
        postgresDeliveryLease(athlete, INTERVALS).release(lease)
      )
    },
  })
}

/** Each of the Athlete's Workouts sent to Intervals.icu or Hevy, by the Workout's ID, and where it stands, soonest first. */
export const workoutDeliveriesOf = (athlete: AthleteScope) =>
  workoutDeliveriesTo(athlete)

/** Deletes the Connections, sealed tokens included, Imports, Deliveries, leases, Hevy routine IDs and the Exercise List of an Athlete whose account is erased; revokeIntervalsBeforeErasure runs first. */
export const providersEraser = eraserOf(
  importsTable,
  deliveriesTable,
  deliveryLeasesTable,
  hevyRoutinesTable,
  hevyExercisesTable,
  connectionsTable
)

export const providersCopier: Copier = [
  copied(connectionsTable, {
    leaveOut: ['sealedAccessToken', 'sealedRefreshToken'],
  }),
  copied(importsTable),
  copied(deliveriesTable),
  copied(hevyRoutinesTable),
  copied(hevyExercisesTable),
]

type AsAthlete = <T>(work: (athlete: AthleteScope) => Promise<T>) => Promise<T>

/** A message's payload asks for nothing: each Hevy job reads what it needs as the Athlete. */
const NO_PAYLOAD = {}

// A new Connection asks for its workouts and sends the plan in the same transaction, so they commit together or not at all.
const saveHevy = async (
  athlete: AthleteScope,
  connection: Parameters<AthletesConnections['save']>[0]
) => {
  const connections = recordedConnections(athlete)
  const replaced = await connections.find(HEVY)
  await connections.save(connection)
  await removeOtherAccountsActivities(athlete, replaced, connection)
  // Another Hevy account: its routines are not this account's.
  if (
    replaced !== undefined &&
    replaced.providerAthleteId !== connection.providerAthleteId
  ) {
    await postgresAthletesDeliveries(athlete, HEVY).forgetAll()
    await postgresHevyRoutines(athlete).forgetAll()
    await postgresExerciseList(athlete).forget()
  }
  // Marks kept while Hevy was disconnected plan again from the next Draft.
  await setExerciseMarksInUse(athlete, true)
  if ((await currentAthlete(athlete)).synthetic) return
  await recordMessage(athlete, {
    type: 'sync hevy workouts',
    payload: NO_PAYLOAD,
  })
  await recordMessage(athlete, {
    type: 'sync hevy exercises',
    payload: NO_PAYLOAD,
  })
  await recordMessage(athlete, {
    type: 'deliver workouts',
    payload: NO_PAYLOAD,
  })
}

const connectingHevyPorts = async (
  asAthlete: AsAthlete,
  settings: ProvidersSettings,
  athleteId: string
): Promise<ConnectHevyPorts> => ({
  athleteId,
  auth: httpHevyAuth(settings.hevyAuth),
  secrets: await webCryptoSecrets(settings.tokenKey),
  find: () => asAthlete((athlete) => recordedConnections(athlete).find(HEVY)),
  save: (connection) => asAthlete((athlete) => saveHevy(athlete, connection)),
  now: () => new Date(),
})

/** Where to send the Athlete to let TrainWise into their Hevy account; `asAthlete` runs each read in a transaction as the signed-in Athlete. */
export const startConnectingHevy = async (
  asAthlete: AsAthlete,
  settings: ProvidersSettings,
  athleteId: string,
  redirectUri: string
) =>
  startConnectingHevyWith(
    await connectingHevyPorts(asAthlete, settings, athleteId),
    redirectUri
  )

/** Exchanges the code Hevy sent back for the Athlete's tokens, outside any transaction, and saves the Connection. */
export const finishConnectingHevy = async (
  asAthlete: AsAthlete,
  settings: ProvidersSettings,
  athleteId: string,
  request: {
    readonly code: string
    readonly state: string
    readonly redirectUri: string
  }
) =>
  finishConnectingHevyWith(
    await connectingHevyPorts(asAthlete, settings, athleteId),
    request
  )

/** The Athlete's Connection to Hevy, without its tokens. */
export const hevyConnectionOf = (athlete: AthleteScope) =>
  connectionOf(athlete, HEVY)

/** Whether the Athlete's Hevy Connection works, so their Exercise List and own exercise changes are in use; a lost one is not. */
export const hevyInUse = async (athlete: AthleteScope): Promise<boolean> => {
  const connection = await connectionOf(athlete, HEVY)
  return connection !== undefined && connection.lostAt === null
}

// Renewing a token is three short transactions as the Athlete, so none is held open while Hevy answers.
const hevyTokensFor = (
  asAthlete: <T>(
    work: (athlete: AthleteScope) => Promise<T>
  ) => Promise<T | undefined>
): AskHevyPorts['tokens'] => ({
  claimRefresh: async (...args) =>
    (await asAthlete((athlete) =>
      postgresHevyTokens(athlete).claimRefresh(...args)
    )) === true,
  saveRefreshed: async (...args) => {
    await asAthlete((athlete) =>
      postgresHevyTokens(athlete).saveRefreshed(...args)
    )
  },
  releaseRefresh: async (...args) => {
    await asAthlete((athlete) =>
      postgresHevyTokens(athlete).releaseRefresh(...args)
    )
  },
})

const clearingPorts = async (
  asAthlete: <T>(
    work: (athlete: AthleteScope) => Promise<T>
  ) => Promise<T | undefined>,
  athleteId: string,
  settings: Pick<ImportSettings, 'hevyUrl' | 'hevyAuth' | 'tokenKey'>
): Promise<ClearHevyPorts> => ({
  athleteId,
  connections: {
    find: (provider) =>
      asAthlete((athlete) => recordedConnections(athlete).find(provider)),
    markLost: async (provider, connectedAt, at) => {
      await asAthlete((athlete) =>
        recordedConnections(athlete).markLost(provider, connectedAt, at)
      )
    },
  },
  tokens: hevyTokensFor(asAthlete),
  auth: httpHevyAuth(settings.hevyAuth),
  secrets: await webCryptoSecrets(settings.tokenKey),
  hevy: httpHevy(settings.hevyUrl),
  claim: async (leaseId) =>
    (await asAthlete((athlete) =>
      postgresDeliveryLease(athlete, HEVY).claim(leaseId, LEASE_MS)
    )) ?? { outcome: 'not connected' },
  slots: async () =>
    (await asAthlete((athlete) => postgresHevyRoutines(athlete).list())) ?? [],
  now: Date.now,
})

/**
 * Empties and renames the Athlete's TrainWise routines in Hevy, best effort,
 * then deletes the Connection, its tokens, the routine IDs, the Deliveries and
 * the lease. Leaving never waits on Hevy, and the delete commits whatever it
 * answered. Hevy documents no way to revoke a token, so TrainWise forgets it.
 */
export const disconnectHevy = async (
  asAthlete: AsAthlete,
  settings: ProvidersSettings
): Promise<
  | { readonly outcome: 'not connected' }
  | {
      readonly outcome: 'disconnected'
      readonly clearing:
        | ClearingHevy
        | { readonly outcome: 'failed'; readonly error: unknown }
    }
> => {
  const athleteId = await asAthlete(async (athlete) => athlete.athleteId)
  // Caught, as erasing does, since a Hevy that answers in an unknown shape must never keep the Athlete from leaving.
  const clearing = await clearHevyRoutines(
    await clearingPorts(asAthlete, athleteId, settings)
  ).catch((error: unknown) => ({ outcome: 'failed' as const, error }))
  const taken = await asAthlete(async (athlete) => {
    const connection = await recordedConnections(athlete).take(HEVY)
    // Kept on its Activities, so connecting another account later removes them.
    if (connection !== undefined)
      await claimActivitiesOfUnknownAccount(athlete, sourceOf(connection))
    await postgresAthletesDeliveries(athlete, HEVY).forgetAll()
    await postgresHevyRoutines(athlete).forgetAll()
    await postgresExerciseList(athlete).forget()
    await postgresDeliveryLease(athlete, HEVY).forget()
    // Kept, but planning nothing until Hevy is connected again.
    await setExerciseMarksInUse(athlete, false)
    return connection
  })
  return taken === undefined
    ? { outcome: 'not connected' }
    : { outcome: 'disconnected', clearing }
}

/** Before a real Athlete's account is erased, empties their TrainWise routines in Hevy, best effort; providersEraser deletes the rest. */
export const clearHevyBeforeErasure = async (
  connection: JobsConnection,
  athleteId: string,
  settings: ImportSettings
): Promise<ClearingHevy> =>
  clearHevyRoutines(
    await clearingPorts(
      (work) => asRealAthlete(connection, athleteId, work),
      athleteId,
      settings
    )
  )

/** How often an Update may ask for the Athlete's Hevy workouts: the phone asks for one far more often. */
export const HEVY_READ_EVERY_MS = 5 * 60 * 1000

/**
 * Asks for the Athlete's Hevy workouts to be read, as the phone asking for
 * an Update does, at most once per HEVY_READ_EVERY_MS, since Hevy's webhook
 * says only when a workout is saved, never when one is changed or deleted.
 * Nothing is asked without a working Connection.
 */
export const askForHevyWorkouts = async (
  athlete: AthleteScope,
  now: Date
): Promise<void> => {
  const connection = await connectionOf(athlete, HEVY)
  if (connection === undefined || connection.lostAt !== null) return
  const window = Math.floor(now.getTime() / HEVY_READ_EVERY_MS)
  await recordMessage(athlete, {
    type: 'sync hevy workouts',
    payload: NO_PAYLOAD,
    id: messageIdFor(`sync-hevy-workouts:${athlete.athleteId}:${window}`),
  })
}

// Each port is its own short transaction as the Athlete, so none is held open while Hevy answers.
const askingHevyPorts = async (
  connection: JobsConnection,
  athleteId: string,
  settings: ImportSettings
) => ({
  athleteId,
  connections: {
    find: (provider: Parameters<AthletesConnections['find']>[0]) =>
      asRealAthlete(connection, athleteId, (athlete) =>
        recordedConnections(athlete).find(provider)
      ),
    markLost: async (
      ...[provider, connectedAt, at]: Parameters<
        AthletesConnections['markLost']
      >
    ) => {
      await asRealAthlete(connection, athleteId, (athlete) =>
        recordedConnections(athlete).markLost(provider, connectedAt, at)
      )
    },
  },
  tokens: hevyTokensFor((work) => asRealAthlete(connection, athleteId, work)),
  auth: httpHevyAuth(settings.hevyAuth),
  secrets: await webCryptoSecrets(settings.tokenKey),
  hevy: httpHevy(settings.hevyUrl),
  now: Date.now,
})

/** Reads a real Athlete's Hevy workouts of the last fortnight into strength Activities, acting only through asRealAthlete. */
export const syncHevyWorkoutsOf = async (
  connection: JobsConnection,
  athleteId: string,
  settings: ImportSettings
) =>
  syncHevyWorkouts({
    ...(await askingHevyPorts(connection, athleteId, settings).then(
      (ports) => ({
        ...ports,
        // Reading Hevy waits for the Athlete's agreement; sending Workouts to it does not, so only this read is held.
        connections: {
          ...ports.connections,
          find: findIfAgreed(connection, athleteId),
        },
      })
    )),
    position: async () =>
      (await asRealAthlete(connection, athleteId, updatePositionOf)) ?? 0,
    timeZone: async () =>
      (await asRealAthlete(connection, athleteId, timeZoneOf)) ?? null,
    write: async (connectedAt, { store, remove, notRemovedAfter }) => {
      await asRealAthlete(connection, athleteId, async (athlete) => {
        // Held, so a disconnect waits, and a Connection replaced since the read gets nothing from the old account.
        const held = await holdConnection(athlete, HEVY)
        if (held?.connectedAt.getTime() !== connectedAt.getTime()) return
        await recordActivitiesFrom(athlete, sourceOf(held), store, {
          notRemovedAfter,
        })
        await removeActivitiesFrom(athlete, HEVY, remove)
      })
    },
  })

/** Keeps a real Athlete's next strength Workouts in their Hevy folder, acting only through asRealAthlete. */
export const deliverHevyWorkoutsOf = async (
  connection: JobsConnection,
  athleteId: string,
  settings: ImportSettings
) => {
  const asAthlete = <T>(work: (athlete: AthleteScope) => Promise<T>) =>
    asRealAthlete(connection, athleteId, work)
  const lease = (athlete: AthleteScope) => postgresDeliveryLease(athlete, HEVY)
  const delivered = recordedDeliveries(HEVY)
  return deliverHevyWorkouts({
    ...(await askingHevyPorts(connection, athleteId, settings)),
    newLeaseId: () => uuidv7(),
    claim: async (leaseId) =>
      (await asAthlete((athlete) =>
        lease(athlete).claim(leaseId, LEASE_MS)
      )) ?? {
        outcome: 'not connected',
      },
    read: async () =>
      (await asAthlete(async (athlete) => {
        // With the Athlete's own changes, so a changed strength Workout reaches Hevy as they changed it.
        const current = await currentSeasonPlanAsChangedOf(athlete)
        return {
          approved:
            current === null
              ? null
              : { versionId: current.id, plan: current.plan },
          deliveries: await delivered.list(athlete),
          slots: await postgresHevyRoutines(athlete).list(),
          timeZone: await timeZoneOf(athlete),
          lifted: await liftedSince(
            athlete,
            new Date(Date.now() - LAST_LIFTED_WITHIN_DAYS * DAY_MS)
          ),
        }
      })) ?? {
        approved: null,
        deliveries: [],
        slots: [],
        timeZone: null,
        lifted: [],
      },
    doneOn: async (day) =>
      (await asAthlete((athlete) => workoutDoneOn(athlete, day))) === true,
    mark: async (held, marked) =>
      (await asAthlete(async (athlete) => {
        if ((await lease(athlete).holds(held)) !== 'held') return false
        await delivered.save(athlete, marked)
        return true
      })) === true,
    keepSlot: async (held, slot) => {
      await asAthlete(async (athlete) => {
        const holds = await lease(athlete).holds(held)
        // A disconnect forgot the routines, and nothing may put them back.
        if (holds === 'gone') return
        // Another run may have sent since, so only the ID is sure.
        await postgresHevyRoutines(athlete).save(
          holds === 'held' ? slot : { ...slot, content: null }
        )
      })
    },
    settle: async (held, versionId, { sent, forgotten }) =>
      (await asAthlete(async (athlete) => {
        const deliveries = postgresAthletesDeliveries(athlete, HEVY)
        const holds = await lease(athlete).holds(held)
        if (holds === 'gone') return false
        if (holds === 'held') {
          await delivered.save(athlete, sent)
          await deliveries.forget(forgotten)
        } else
          await deliveries.save(
            sent.map((each) => ({ ...each, status: 'sending', content: null }))
          )
        if (
          holds === 'lost' ||
          ((await currentSeasonPlanOf(athlete))?.id ?? null) !== versionId
        )
          await recordMessage(athlete, {
            type: 'deliver workouts',
            payload: NO_PAYLOAD,
          })
        return holds === 'held'
      })) === true,
    release: async (held) => {
      await asAthlete((athlete) => lease(athlete).release(held))
    },
  })
}

/** Copies a real Athlete's Exercise List from Hevy, acting only through asRealAthlete. */
export const syncExerciseListOf = async (
  connection: JobsConnection,
  athleteId: string,
  settings: ImportSettings
) =>
  syncExerciseList({
    ...(await askingHevyPorts(connection, athleteId, settings)),
    write: async (connectedAt, templates) => {
      await asRealAthlete(connection, athleteId, async (athlete) => {
        // Held, so a disconnect waits, and a Connection replaced since the read keeps nothing of the old account.
        const held = await holdConnection(athlete, HEVY)
        if (held?.connectedAt.getTime() !== connectedAt.getTime()) return
        await postgresExerciseList(athlete).replace(templates, new Date())
      })
    },
  })

// Hevy publishes no rate limit, so at most one read of the list a quarter hour, however often a search finds it stale or finds nothing.
const EXERCISE_LIST_ASK_EVERY_MS = 15 * 60 * 1000

/** What a search of the Exercise List found, or that the Athlete has none, such as one without Hevy. */
export type ExercisesFound =
  | { readonly listed: false; readonly asked: boolean }
  | {
      readonly listed: true
      readonly exercises: readonly HevyExerciseTemplate[]
      /** A fresh copy was asked of Hevy, since this one is old or found nothing. */
      readonly asked: boolean
    }

/**
 * Searches the Athlete's copy of their Exercise List, never waiting on Hevy:
 * a copy older than a week, or a search that finds nothing, asks for a fresh
 * one, at most once a quarter hour and only with a working Connection, which
 * a later search reads.
 */
export const searchExerciseListOf = async (
  athlete: AthleteScope,
  search: ExerciseSearch,
  most: number,
  now: Date
): Promise<ExercisesFound> => {
  const list = postgresExerciseList(athlete)
  const fetchedAt = await list.fetchedAt()
  const exercises =
    fetchedAt === null
      ? []
      : searchExerciseList(await list.list(), search, most)
  const stale =
    fetchedAt === null ||
    now.getTime() - fetchedAt.getTime() > EXERCISE_LIST_FRESH_MS ||
    exercises.length === 0
  const asked = stale && (await askForExerciseList(athlete, now))
  return fetchedAt === null
    ? { listed: false, asked }
    : { listed: true, exercises, asked }
}

const askForExerciseList = async (
  athlete: AthleteScope,
  now: Date
): Promise<boolean> => {
  const connection = await connectionOf(athlete, HEVY)
  if (connection === undefined || connection.lostAt !== null) return false
  if ((await currentAthlete(athlete)).synthetic) return false
  const window = Math.floor(now.getTime() / EXERCISE_LIST_ASK_EVERY_MS)
  await recordMessage(athlete, {
    type: 'sync hevy exercises',
    payload: NO_PAYLOAD,
    id: messageIdFor(`sync-hevy-exercises:${athlete.athleteId}:${window}`),
  })
  return true
}

/** The Athlete's whole copy of their Exercise List and when it was read, as an Update carries it; null while Hevy is not connected, as the List is then unused, or before it is read. */
export const exerciseListOf = async (
  athlete: AthleteScope
): Promise<{
  readonly readAt: Date
  readonly exercises: HevyExerciseTemplate[]
} | null> => {
  if (!(await hevyInUse(athlete))) return null
  const list = postgresExerciseList(athlete)
  const readAt = await list.fetchedAt()
  return readAt === null ? null : { readAt, exercises: await list.list() }
}

/** The exercises of the Athlete's Exercise List with these Hevy IDs, those it holds. */
export const listedExercisesOf = async (
  athlete: AthleteScope,
  ids: readonly string[]
): Promise<HevyExerciseTemplate[]> =>
  (await postgresExerciseList(athlete).list()).filter((each) =>
    ids.includes(each.id)
  )

/** Stores an Exercise List as if read from Hevy, for the Coach's eval, whose Synthetic Athletes have no Hevy account. */
export const keepExerciseListFor = (
  athlete: AthleteScope,
  templates: readonly HevyExerciseTemplate[],
  at: Date
): Promise<void> => postgresExerciseList(athlete).replace(templates, at)
