import { eq } from 'drizzle-orm'

import type { AthleteScope, UserScope } from '@/domain/db/connection'

import type { Athlete } from '../domain/athlete'
import type { AthleteProfiles, UsersAthlete } from '../app/ports'
import { athleteProfiles, athletes } from './tables'

const toAthlete = (row: typeof athletes.$inferSelect): Athlete => ({
  id: row.id,
  createdAt: row.createdAt,
})

/*
 * Every query names the User or Athlete the repository was made for, even
 * though row-level security would hide anyone else's rows anyway: either
 * wall alone keeps one athlete's data from another.
 */
export const postgresUsersAthlete = ({
  tx,
  userId,
}: UserScope): UsersAthlete => ({
  findOrAdd: async (candidate) => {
    // Two first requests at once both try; the unique User makes the second wait, then add nothing.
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
  add: async (profile) => {
    if (profile.athleteId !== athleteId)
      throw new Error('An Athlete Profile was added for another Athlete.')
    await tx.insert(athleteProfiles).values({ athleteId })
  },
})
