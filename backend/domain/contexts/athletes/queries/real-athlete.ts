import { eq, sql } from 'drizzle-orm'

import {
  actForUser,
  type AthleteScope,
  type JobsConnection,
  type Named,
} from '@/domain/db/connection'

import { athletes } from '../adapters/tables'

/**
 * Runs `work` in one transaction as a real Athlete, for a background job, as
 * a request from them would. Answers undefined for a Synthetic Athlete or one
 * that is gone, since trainwise_jobs, which looks the User up, sees neither.
 */
export const asRealAthlete = async <T>(
  connection: JobsConnection,
  athleteId: string,
  work: (athlete: AthleteScope) => Promise<T>,
  /** For erasing that User's account: holds their lock alone, and acts only if the Athlete is still theirs. */
  erasingUserId?: string
): Promise<T | undefined> => {
  const [found] = await connection.acrossAthletes((tx) =>
    tx
      .select({ userId: athletes.userId })
      .from(athletes)
      .where(eq(athletes.id, athleteId))
  )
  if (found === undefined) return undefined
  if (erasingUserId !== undefined && found.userId !== erasingUserId)
    return undefined
  return connection[actForUser](
    found.userId,
    (user) => work(user.forAthlete(athleteId)),
    erasingUserId === undefined ? 'shared' : 'exclusive'
  )
}

/** Up to `most` real Athletes with their Users, picked at random, for the isolation check to name. */
export const someRealAthletes = (
  connection: JobsConnection,
  most: number
): Promise<Named[]> =>
  connection.acrossAthletes((tx) =>
    tx
      .select({ userId: athletes.userId, athleteId: athletes.id })
      .from(athletes)
      .orderBy(sql`random()`)
      .limit(most)
  )
