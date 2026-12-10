import { and, eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { ReadinessStore, StoredReadiness } from '../app/readiness'
import { readiness } from './tables'

/** The Athlete's stored Readiness, through their own scope. */
export const postgresReadiness = ({
  tx,
  athleteId,
}: AthleteScope): ReadinessStore => ({
  storedOn: async (day) => {
    const [row] = await tx
      .select({
        day: readiness.day,
        engineVersion: readiness.engineVersion,
        engineInput: readiness.engineInput,
        readiness: readiness.readiness,
        workedOutAt: readiness.workedOutAt,
      })
      .from(readiness)
      .where(and(eq(readiness.athleteId, athleteId), eq(readiness.day, day)))
    return row
  },
  store: async (stored: StoredReadiness) => {
    await tx
      .insert(readiness)
      .values({ athleteId, ...stored })
      .onConflictDoUpdate({
        target: [readiness.athleteId, readiness.day],
        set: {
          engineVersion: stored.engineVersion,
          engineInput: stored.engineInput,
          readiness: stored.readiness,
          workedOutAt: stored.workedOutAt,
        },
      })
  },
})
