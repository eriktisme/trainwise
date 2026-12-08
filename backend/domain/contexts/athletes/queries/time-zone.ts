import { eq, isNotNull } from 'drizzle-orm'

import type { AthleteScope, Transaction } from '@/domain/db/connection'

import { athleteProfiles } from '../adapters/tables'

/** The IANA zone the Athlete's phone last sent, or null when none has, as on an older app. */
export const timeZoneOf = async ({
  tx,
  athleteId,
}: AthleteScope): Promise<string | null> => {
  const [profile] = await tx
    .select({ timeZone: athleteProfiles.timeZone })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.athleteId, athleteId))
  return profile?.timeZone ?? null
}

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
