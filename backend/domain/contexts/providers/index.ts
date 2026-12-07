import type { AthleteScope } from '@/domain/db/connection'

import {
  type ConnectPorts,
  finishConnecting,
  startConnecting,
} from './app/connect'
import { disconnect } from './app/disconnect'
import { INTERVALS } from './domain/connection'
import { httpIntervals, type IntervalsSettings } from './adapters/intervals'
import { postgresAthletesConnections } from './adapters/postgres'
import { webCryptoSecrets } from './adapters/secrets'
import { connectionOf } from './queries/connection'

export type { Connecting } from './app/connect'
export type { Disconnecting, Revocation } from './app/disconnect'
export type { Connection, Provider } from './domain/connection'
export type { IntervalsSettings } from './adapters/intervals'
export { appReturnUrl } from './domain/approval'

export interface ProvidersSettings {
  readonly intervals: IntervalsSettings
  /** 32 bytes as 64 hex characters, from the Worker's PROVIDER_TOKEN_KEY secret. */
  readonly tokenKey: string
}

const portsFor = async (
  athlete: AthleteScope,
  settings: ProvidersSettings
): Promise<ConnectPorts> => ({
  athleteId: athlete.athleteId,
  connections: postgresAthletesConnections(athlete),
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
      asAthlete(async (athlete) => ({
        athleteId: athlete.athleteId,
        connection: await postgresAthletesConnections(athlete).take(INTERVALS),
      })),
    intervals: httpIntervals(settings.intervals),
    secrets: await webCryptoSecrets(settings.tokenKey),
  })

export const intervalsConnectionOf = (athlete: AthleteScope) =>
  connectionOf(athlete, INTERVALS)
