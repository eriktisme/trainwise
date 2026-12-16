import { eq, max } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { AthletesKeptWeeks } from '../app/kept-weeks'
import { keptWeeks } from './tables'

// Filters by Athlete even though row-level security would too, so either alone holds.
export const postgresAthletesKeptWeeks = ({
  tx,
  athleteId,
}: AthleteScope): AthletesKeptWeeks => ({
  lastJudged: async () => {
    const [row] = await tx
      .select({ weekOf: max(keptWeeks.weekOf) })
      .from(keptWeeks)
      .where(eq(keptWeeks.athleteId, athleteId))
    return row?.weekOf ?? null
  },
  keep: async (weeks) => {
    if (weeks.length === 0) return
    await tx
      .insert(keptWeeks)
      .values(weeks.map((week) => ({ athleteId, ...week })))
      .onConflictDoNothing()
  },
})
