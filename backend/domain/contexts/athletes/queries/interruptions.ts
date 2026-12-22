import { and, asc, desc, eq, inArray } from 'drizzle-orm'

import type { AthleteScope, ConsoleScope } from '@/domain/db/connection'

import { type Interruption, MEDICAL_TYPES } from '../domain/interruption'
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

/** The illness, injury and surgery Interruptions that started last, at most `limit`, newest first; read only through the console's health data gate. */
export const medicalInterruptionsOf = (
  { tx, athleteId }: ConsoleScope,
  limit: number
): Promise<
  Pick<Interruption, 'type' | 'startsOn' | 'endsOn' | 'restriction'>[]
> =>
  tx
    .select({
      type: interruptions.type,
      startsOn: interruptions.startsOn,
      endsOn: interruptions.endsOn,
      restriction: interruptions.restriction,
    })
    .from(interruptions)
    .where(
      and(
        eq(interruptions.athleteId, athleteId),
        inArray(interruptions.type, [...MEDICAL_TYPES])
      )
    )
    .orderBy(desc(interruptions.startsOn))
    .limit(limit)
