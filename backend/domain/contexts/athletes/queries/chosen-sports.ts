import { eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { ChosenSport } from '../domain/chosen-sports'
import { chosenSports } from '../adapters/tables'

/** Undefined until the Athlete first chooses. */
export const chosenSportsOf = async ({
  tx,
  athleteId,
}: AthleteScope): Promise<readonly ChosenSport[] | undefined> => {
  const [row] = await tx
    .select({ sports: chosenSports.sports })
    .from(chosenSports)
    .where(eq(chosenSports.athleteId, athleteId))
  return row?.sports
}
