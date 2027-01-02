import { eq } from 'drizzle-orm'

import type {
  AthleteScope,
  ConsoleScope,
  UserScope,
} from '@/domain/db/connection'

import type { Athlete } from '../domain/athlete'
import { athletes } from '../adapters/tables'

export const currentAthlete = async ({
  tx,
  athleteId,
}: AthleteScope | ConsoleScope): Promise<Athlete> => {
  const [row] = await tx
    .select({
      id: athletes.id,
      synthetic: athletes.synthetic,
      createdAt: athletes.createdAt,
    })
    .from(athletes)
    .where(eq(athletes.id, athleteId))
  if (row === undefined)
    throw new Error('The Athlete this transaction is for cannot be read.')
  return row
}

/** The User a console transaction's Athlete belongs to, or undefined once they are erased. */
export const userOfAthlete = async ({
  tx,
  athleteId,
}: ConsoleScope): Promise<string | undefined> => {
  const [row] = await tx
    .select({ userId: athletes.userId })
    .from(athletes)
    .where(eq(athletes.id, athleteId))
  return row?.userId
}

/** The User's Athlete, without making one, for erasing an account that may already be gone. */
export const athleteOfUser = async ({
  tx,
  userId,
}: UserScope): Promise<Athlete | undefined> => {
  const [row] = await tx
    .select({
      id: athletes.id,
      synthetic: athletes.synthetic,
      createdAt: athletes.createdAt,
    })
    .from(athletes)
    .where(eq(athletes.userId, userId))
  return row
}
