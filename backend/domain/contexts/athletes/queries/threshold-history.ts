import { MOST_THRESHOLD_CHANGES } from '@repo/contracts'
import { desc, eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { ThresholdChange } from '../domain/thresholds'
import { thresholdHistory } from '../adapters/tables'

/** How the Athlete's Thresholds moved: the newest changes, oldest first. */
export const thresholdHistoryOf = async ({
  tx,
  athleteId,
}: AthleteScope): Promise<ThresholdChange[]> => {
  const newest = await tx
    .select({
      sport: thresholdHistory.sport,
      measure: thresholdHistory.measure,
      value: thresholdHistory.value,
      setAt: thresholdHistory.setAt,
    })
    .from(thresholdHistory)
    .where(eq(thresholdHistory.athleteId, athleteId))
    .orderBy(desc(thresholdHistory.setAt))
    .limit(MOST_THRESHOLD_CHANGES)
  return newest.toReversed()
}
