import { asc, eq } from 'drizzle-orm'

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
