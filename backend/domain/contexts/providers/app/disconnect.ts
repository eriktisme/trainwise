import type { StoredConnection } from '../domain/connection'
import type { IntervalsApi, Secrets } from './ports'

/** Why Intervals.icu still lists TrainWise, if it does; the token is deleted either way. */
export type Revocation = 'revoked' | 'unavailable' | 'unopenable'

export type Disconnecting =
  | { readonly outcome: 'not connected' }
  | { readonly outcome: 'disconnected'; readonly revocation: Revocation }

export interface DisconnectPorts {
  /** Deletes the Athlete's Connection in a transaction of its own, and answers what it held. */
  readonly take: () => Promise<{
    readonly athleteId: string
    readonly connection: StoredConnection | undefined
  }>
  readonly intervals: IntervalsApi
  readonly secrets: Secrets
}

// Deletes before revoking, so a slow Intervals.icu never holds the transaction open and the token goes whatever it answers; TrainWise held the only copy, so nobody can use it then.
export const disconnect = async (
  ports: DisconnectPorts
): Promise<Disconnecting> => {
  const { athleteId, connection } = await ports.take()
  if (connection === undefined) return { outcome: 'not connected' }
  const token = await ports.secrets
    .openToken(connection.sealedAccessToken, athleteId)
    .catch(() => undefined)
  if (token === undefined)
    return { outcome: 'disconnected', revocation: 'unopenable' }
  return {
    outcome: 'disconnected',
    revocation: await ports.intervals.revoke(token),
  }
}
