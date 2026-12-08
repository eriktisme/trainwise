import { and, eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { Connection, Provider } from '../domain/connection'
import { connections } from '../adapters/tables'

/** The Athlete's Connection to a Provider, without its token. */
export const connectionOf = async (
  { tx, athleteId }: AthleteScope,
  provider: Provider
): Promise<Connection | undefined> => {
  const [found] = await tx
    .select({
      provider: connections.provider,
      providerAthleteId: connections.providerAthleteId,
      scope: connections.scope,
      connectedAt: connections.connectedAt,
      lostAt: connections.lostAt,
    })
    .from(connections)
    .where(
      and(
        eq(connections.athleteId, athleteId),
        eq(connections.provider, provider)
      )
    )
  return found
}
