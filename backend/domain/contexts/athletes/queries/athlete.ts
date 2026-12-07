import { eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { Athlete } from '../domain/athlete'
import { athletes } from '../adapters/tables'

export const currentAthlete = async ({
  tx,
  athleteId,
}: AthleteScope): Promise<Athlete> => {
  const [row] = await tx
    .select({
      id: athletes.id,
      synthetic: athletes.synthetic,
      createdAt: athletes.createdAt,
    })
    .from(athletes)
    .where(eq(athletes.id, athleteId))
  if (row === undefined)
    throw new Error('The signed-in Athlete cannot be read.')
  return row
}
