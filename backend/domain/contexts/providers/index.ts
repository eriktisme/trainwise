import {
  asRealAthlete,
  currentAthlete,
  type Thresholds,
} from '@/domain/contexts/athletes'
import { recordActivitiesFrom } from '@/domain/contexts/training'
import type { AthleteScope, JobsConnection } from '@/domain/db/connection'
import { recordMessage } from '@/domain/outbox'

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
import { INTERVALS } from './domain/connection'
import { httpIntervals, type IntervalsSettings } from './adapters/intervals'
import { httpIntervalsActivities } from './adapters/intervals-activities'
import {
  failIfStalled,
  forgetImport,
  holdConnection,
  postgresAthletesImports,
  stalledImports,
} from './adapters/imports-postgres'
import { syncThresholds } from './app/sync-thresholds'
import { httpIntervalsAthlete } from './adapters/intervals-athlete'
import { postgresAthletesConnections } from './adapters/postgres'
import { webCryptoSecrets } from './adapters/secrets'
import { connectionOf } from './queries/connection'

export type { Connecting } from './app/connect'
export type { Disconnecting, Revocation } from './app/disconnect'
export type { SyncingThresholds } from './app/sync-thresholds'
export { athletesConnectedToIntervals } from './queries/connected'
export type { Connection, Provider } from './domain/connection'
export type { IntervalsSettings } from './adapters/intervals'
export type { ImportEnd, RequestBudget, Steps } from './app/import'
export type { Import, ImportStatus } from './domain/import'
export {
  type BudgetState,
  EMPTY_BUDGET,
  INTERVALS_LIMITS,
  pause as pauseBudget,
  reserve as reserveRequest,
} from './domain/budget'
export { appReturnUrl } from './domain/approval'

export interface ProvidersSettings {
  readonly intervals: IntervalsSettings
  /** 32 bytes as 64 hex characters, from the Worker's PROVIDER_TOKEN_KEY secret. */
  readonly tokenKey: string
}

/** A message's payload when an Athlete connects Intervals.icu, which starts the Import. */
export type IntervalsConnected = { readonly connectedAt: string }

// A new Connection starts its Import and asks for its Thresholds in the same transaction, so they commit together or not at all.
const startingImports = (athlete: AthleteScope): AthletesConnections => {
  const connections = postgresAthletesConnections(athlete)
  return {
    ...connections,
    save: async (connection) => {
      await connections.save(connection)
      // A Synthetic Athlete's training is made up, so nothing is imported for one.
      if ((await currentAthlete(athlete)).synthetic) return
      await postgresAthletesImports(athlete, INTERVALS).start(
        connection.connectedAt
      )
      const payload: IntervalsConnected = {
        connectedAt: connection.connectedAt.toISOString(),
      }
      await recordMessage(athlete, { type: 'intervals connected', payload })
      await recordMessage(athlete, { type: 'sync thresholds', payload: {} })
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
) => finishConnecting(await portsFor(athlete, settings), request)

/** `asAthlete` runs its work in a transaction as the signed-in Athlete; revoking happens after it commits. */
export const disconnectIntervals = async (
  asAthlete: <T>(work: (athlete: AthleteScope) => Promise<T>) => Promise<T>,
  settings: ProvidersSettings
) =>
  disconnect({
    take: () =>
      asAthlete(async (athlete) => {
        // Waits for a page the Import is fetching, which holds the Connection, so its token is never used after this commits.
        const connection =
          await postgresAthletesConnections(athlete).take(INTERVALS)
        await forgetImport(athlete, INTERVALS)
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
              holdConnection: () => holdConnection(athlete, INTERVALS),
              imports: postgresAthletesImports(athlete, INTERVALS),
              record: (activities) =>
                recordActivitiesFrom(athlete, INTERVALS, activities),
            })
          )
        ),
      now: () => new Date(),
    },
    run.connectedAt
  )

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
/**
 * Copies a real Athlete's Thresholds and Zones from Intervals.icu. It reads
 * the token as the Athlete through asRealAthlete in a short transaction,
 * asks the request budget, asks Intervals.icu with no transaction open, then
 * has `mirror` write what it said. A Synthetic Athlete, whom asRealAthlete
 * never acts for, is never asked about. Connecting, the nightly run and,
 * later, Intervals.icu's SPORT_SETTINGS_UPDATED webhook all end here.
 */
export const syncIntervalsThresholds = async (
  connection: JobsConnection,
  athleteId: string,
  settings: ImportSettings,
  budget: RequestBudget,
  mirror: (thresholds: Thresholds) => Promise<void>
) =>
  syncThresholds({
    athleteId,
    connections: {
      find: (provider) =>
        asRealAthlete(connection, athleteId, (athlete) =>
          postgresAthletesConnections(athlete).find(provider)
        ),
    },
    intervals: httpIntervalsAthlete(settings.intervalsUrl),
    secrets: await webCryptoSecrets(settings.tokenKey),
    mirror,
    budget,
    now: Date.now,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  })
