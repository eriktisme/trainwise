import { eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { Athlete } from '../domain/athlete'
import { athletes } from '../adapters/tables'

/** The Athlete a transaction is for. */
export const currentAthlete = async ({
  tx,
  athleteId,
}: AthleteScope): Promise<Athlete> => {
  const [row] = await tx
    .select({ id: athletes.id, createdAt: athletes.createdAt })
    .from(athletes)
    .where(eq(athletes.id, athleteId))
  if (row === undefined)
    throw new Error('The signed-in Athlete cannot be read.')
  return row
}
