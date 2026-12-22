import { desc, eq } from 'drizzle-orm'

import type { ConsoleScope } from '@/domain/db/connection'

import {
  seasonPlanApprovals,
  seasonPlanDeclines,
  seasonPlanVersions,
} from '../adapters/tables'

/** Where the Athlete stands with their Season Plan, without what any Version plans or was made from, which can hold health data. */
export interface PlanStanding {
  /** When they accepted the current Version; null before they accepted any. */
  readonly acceptedAt: Date | null
  /** When the Draft that waits for them was made; null when none does. */
  readonly draftWaitingSince: Date | null
}

/** The same current Version and Draft as `seasonPlansOf` gives the phone, by their dates alone. */
export const planStandingOf = async ({
  tx,
  athleteId,
}: ConsoleScope): Promise<PlanStanding> => {
  const [current] = await tx
    .select({
      id: seasonPlanApprovals.versionId,
      acceptedAt: seasonPlanApprovals.approvedAt,
    })
    .from(seasonPlanApprovals)
    .where(eq(seasonPlanApprovals.athleteId, athleteId))
    .orderBy(desc(seasonPlanApprovals.approvedAt))
    .limit(1)
  const [newest] = await tx
    .select({
      id: seasonPlanVersions.id,
      draftedAt: seasonPlanVersions.draftedAt,
      declined: seasonPlanDeclines.versionId,
    })
    .from(seasonPlanVersions)
    .leftJoin(
      seasonPlanDeclines,
      eq(seasonPlanDeclines.versionId, seasonPlanVersions.id)
    )
    .where(eq(seasonPlanVersions.athleteId, athleteId))
    .orderBy(desc(seasonPlanVersions.draftedAt), desc(seasonPlanVersions.id))
    .limit(1)
  const waits =
    newest !== undefined &&
    newest.id !== current?.id &&
    newest.declined === null
  return {
    acceptedAt: current?.acceptedAt ?? null,
    draftWaitingSince: waits ? newest.draftedAt : null,
  }
}
