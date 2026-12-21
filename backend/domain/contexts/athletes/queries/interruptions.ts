import { asc, eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { Interruption } from '../domain/interruption'
import { interruptions } from '../adapters/tables'

export const INTERRUPTION = {
  id: interruptions.id,
  type: interruptions.type,
  startsOn: interruptions.startsOn,
  endsOn: interruptions.endsOn,
  restriction: interruptions.restriction,
  easeBack: interruptions.easeBack,
  stillPossible: interruptions.stillPossible,
}

/** Every Interruption, ended or not, in the order they start. */
export const interruptionsOf = ({
  tx,
  athleteId,
}: AthleteScope): Promise<Interruption[]> =>
  tx
    .select(INTERRUPTION)
    .from(interruptions)
    .where(eq(interruptions.athleteId, athleteId))
    .orderBy(asc(interruptions.startsOn), asc(interruptions.id))
