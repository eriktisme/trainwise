import { eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { SportsChoice } from '../domain/chosen-sports'
import { chosenSports } from '../adapters/tables'

/** Undefined until the Athlete first chooses. */
export const chosenSportsOf = async ({
  tx,
  athleteId,
}: AthleteScope): Promise<SportsChoice | undefined> => {
  const [row] = await tx
    .select({
      sports: chosenSports.sports,
      strengthFocus: chosenSports.strengthFocus,
    })
    .from(chosenSports)
    .where(eq(chosenSports.athleteId, athleteId))
  return row
}
