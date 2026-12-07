import { eq } from 'drizzle-orm'

import type { AthleteScope, UserScope } from '@/domain/db/connection'

import type { Athlete } from '../domain/athlete'
import type { AthleteProfiles, UsersAthlete } from '../app/ports'
import { athleteProfiles, athletes } from './tables'

const toAthlete = (row: typeof athletes.$inferSelect): Athlete => ({
  id: row.id,
  createdAt: row.createdAt,
})

// Filters by the bound User or Athlete even though row-level security would too: either wall alone holds.
export const postgresUsersAthlete = ({
  tx,
  userId,
}: UserScope): UsersAthlete => ({
  findOrAdd: async (candidate) => {
    // Concurrent first requests: the unique user_id makes the later ones wait, then add nothing.
    const [added] = await tx
      .insert(athletes)
      .values({ ...candidate, userId })
      .onConflictDoNothing({ target: athletes.userId })
      .returning()
    if (added !== undefined)
      return { outcome: 'added', athlete: toAthlete(added) }
    const [found] = await tx
      .select()
      .from(athletes)
      .where(eq(athletes.userId, userId))
    if (found === undefined)
      throw new Error('The User has an Athlete that cannot be read.')
    return { outcome: 'found', athlete: toAthlete(found) }
  },
})

export const postgresAthleteProfiles = ({
  tx,
  athleteId,
}: AthleteScope): AthleteProfiles => ({
  addEmpty: async () => {
    await tx.insert(athleteProfiles).values({ athleteId })
  },
})
