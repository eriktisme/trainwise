import { and, asc, eq, isNull } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import { insightOf } from '../adapters/insights-postgres'
import { insights } from '../adapters/tables'
import type { Insight } from '../domain/insight'

/** The Athlete's open Insights they have not dismissed, oldest first, as an Update carries them. */
export const insightsOf = async ({
  tx,
  athleteId,
}: AthleteScope): Promise<Insight[]> =>
  (
    await tx
      .select()
      .from(insights)
      .where(
        and(
          eq(insights.athleteId, athleteId),
          isNull(insights.passedOn),
          isNull(insights.dismissedAt)
        )
      )
      .orderBy(asc(insights.raisedOn), asc(insights.id))
  ).map(insightOf)
