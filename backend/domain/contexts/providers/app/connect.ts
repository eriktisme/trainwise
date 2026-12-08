import { type Approval, isCurrent } from '../domain/approval'
import {
  type Connection,
  INTERVALS,
  INTERVALS_SCOPE,
} from '../domain/connection'
import type { AthletesConnections, IntervalsApi, Secrets } from './ports'

export interface ConnectPorts {
  readonly athleteId: string
  readonly connections: AthletesConnections
  readonly intervals: IntervalsApi
  readonly secrets: Secrets
  readonly now: () => Date
}

export type Connecting =
  | { readonly outcome: 'connected'; readonly connection: Connection }
  | { readonly outcome: 'expired' }
  | { readonly outcome: 'refused' }
  | { readonly outcome: 'unavailable' }

const withoutToken = ({
  provider,
  providerAthleteId,
  scope,
  connectedAt,
  lostAt,
}: Connection): Connection => ({
  provider,
  providerAthleteId,
  scope,
  connectedAt,
  lostAt,
})

/** Where to send the Athlete to approve read access at Intervals.icu. */
export const startConnecting = async (
  ports: ConnectPorts,
  redirectUri: string
): Promise<string> => {
  const verifier = ports.secrets.newVerifier()
  const approval: Approval = {
    athleteId: ports.athleteId,
    verifier,
    issuedAt: ports.now(),
  }
  return ports.intervals.authorizeUrl({
    state: await ports.secrets.sealApproval(approval),
    challenge: await ports.secrets.challengeOf(verifier),
    redirectUri,
    scope: INTERVALS_SCOPE,
  })
}

// Exchanged on the server, so the client secret and the PKCE verifier never reach the phone.
export const finishConnecting = async (
  ports: ConnectPorts,
  request: {
    readonly code: string
    readonly state: string
    readonly redirectUri: string
  }
): Promise<Connecting> => {
  const approval = await ports.secrets.openApproval(request.state)
  if (
    approval === undefined ||
    !isCurrent(approval, ports.athleteId, ports.now())
  )
    return { outcome: 'expired' }

  const exchange = await ports.intervals.exchange({
    code: request.code,
    verifier: approval.verifier,
    redirectUri: request.redirectUri,
  })

  if (exchange.outcome === 'granted') {
    const connection: Connection = {
      provider: INTERVALS,
      providerAthleteId: exchange.providerAthleteId,
      scope: exchange.scope,
      connectedAt: ports.now(),
      lostAt: null,
    }
    await ports.connections.save({
      ...connection,
      sealedAccessToken: await ports.secrets.sealToken(
        exchange.accessToken,
        ports.athleteId
      ),
    })
    return { outcome: 'connected', connection }
  }

  // A code works once, so a retried request whose first answer was lost finds the Connection it made.
  if (exchange.outcome === 'refused') {
    const existing = await ports.connections.find(INTERVALS)
    if (existing !== undefined && existing.connectedAt >= approval.issuedAt)
      return { outcome: 'connected', connection: withoutToken(existing) }
  }
  return { outcome: exchange.outcome }
}
