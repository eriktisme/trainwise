import { asRealAthlete, currentAthlete } from '@/domain/contexts/athletes'
import { recordActivitiesFrom } from '@/domain/contexts/training'
import type { AthleteScope, Connection } from '@/domain/db/connection'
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
  forgetImport,
  holdConnection,
  postgresAthletesImports,
} from './adapters/imports-postgres'
import { postgresAthletesConnections } from './adapters/postgres'
import { webCryptoSecrets } from './adapters/secrets'
import { connectionOf } from './queries/connection'

export type { Connecting } from './app/connect'
export type { Disconnecting, Revocation } from './app/disconnect'
export type { Connection, Provider } from './domain/connection'
export type { IntervalsSettings } from './adapters/intervals'
export type { ImportEnd, RequestBudget, Steps } from './app/import'
export type { Import, ImportStatus } from './domain/import'
export {
  decide as decideRequest,
  INTERVALS_LIMITS,
  type Permit,
} from './domain/budget'
export { appReturnUrl } from './domain/approval'

export interface ProvidersSettings {
  readonly intervals: IntervalsSettings
  /** 32 bytes as 64 hex characters, from the Worker's PROVIDER_TOKEN_KEY secret. */
  readonly tokenKey: string
}

/** A message's payload when an Athlete connects Intervals.icu, which starts the Import. */
export type IntervalsConnected = { readonly connectedAt: string }

// A new Connection starts its Import in the same transaction, so the two commit together or not at all.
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
      use: (connection: Connection) => Promise<T>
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
