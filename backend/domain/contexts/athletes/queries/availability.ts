import { eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { Availability } from '../domain/availability'
import { availabilities } from '../adapters/tables'

/** Undefined until the Athlete first sets it. */
export const availabilityOf = async ({
  tx,
  athleteId,
}: AthleteScope): Promise<Availability | undefined> => {
  const [row] = await tx
    .select()
    .from(availabilities)
    .where(eq(availabilities.athleteId, athleteId))
  return (
    row && {
      hoursPerWeek: row.minutesPerWeek / 60,
      preferredDays: row.preferredDays,
      doubleDays: row.doubleDays,
      gymAccess: row.gymAccess,
    }
  )
}
