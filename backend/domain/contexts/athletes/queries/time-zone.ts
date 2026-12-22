import { eq, isNotNull } from 'drizzle-orm'

import type {
  AthleteScope,
  ConsoleScope,
  Transaction,
} from '@/domain/db/connection'
import { rememberedPerTransaction } from '@/domain/db/remembered'

import { athleteProfiles } from '../adapters/tables'

// An Update asks for the zone seven times; setting it forgets it.
export const rememberedTimeZone = rememberedPerTransaction<string | null>()

/** The IANA zone the Athlete's phone last sent, or null when none has, as on an older app. */
export const timeZoneOf = (
  scope: AthleteScope | ConsoleScope
): Promise<string | null> =>
  rememberedTimeZone.read(scope, async () => {
    const [profile] = await scope.tx
      .select({ timeZone: athleteProfiles.timeZone })
      .from(athleteProfiles)
      .where(eq(athleteProfiles.athleteId, scope.athleteId))
    return profile?.timeZone ?? null
  })

/** As trainwise_jobs: every real Athlete's zone, of those whose phone sent one. */
export const timeZonesAcrossAthletes = async (
  tx: Transaction
): Promise<ReadonlyMap<string, string>> => {
  const rows = await tx
    .select({
      athleteId: athleteProfiles.athleteId,
      timeZone: athleteProfiles.timeZone,
    })
    .from(athleteProfiles)
    .where(isNotNull(athleteProfiles.timeZone))
  return new Map(
    rows.flatMap(({ athleteId, timeZone }) =>
      timeZone === null ? [] : [[athleteId, timeZone] as const]
    )
  )
}
