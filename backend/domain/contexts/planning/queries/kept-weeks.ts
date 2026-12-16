import { and, asc, eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import { keptWeeks } from '../adapters/tables'
import type { KeptWeek } from '../domain/kept-week'

/** Every Week judged, oldest first. */
export const keptWeeksOf = ({
  tx,
  athleteId,
}: AthleteScope): Promise<KeptWeek[]> =>
  tx
    .select({
      weekOf: keptWeeks.weekOf,
      kept: keptWeeks.kept,
      plannedLoad: keptWeeks.plannedLoad,
      doneLoad: keptWeeks.doneLoad,
      forecasts: keptWeeks.forecasts,
    })
    .from(keptWeeks)
    .where(eq(keptWeeks.athleteId, athleteId))
    .orderBy(asc(keptWeeks.weekOf))

/** Whether one Week was kept and when it was judged, or undefined while it is not judged. */
export const judgedWeekOf = async (
  { tx, athleteId }: AthleteScope,
  weekOf: string
): Promise<{ readonly kept: boolean; readonly judgedAt: Date } | undefined> => {
  const [judged] = await tx
    .select({ kept: keptWeeks.kept, judgedAt: keptWeeks.judgedAt })
    .from(keptWeeks)
    .where(
      and(eq(keptWeeks.athleteId, athleteId), eq(keptWeeks.weekOf, weekOf))
    )
  return judged
}
