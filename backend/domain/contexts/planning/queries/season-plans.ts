import { and, eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { SeasonPlanVersion } from '../domain/season-plan'
import { postgresAthletesSeasonPlans } from '../adapters/season-plans-postgres'
import { seasonPlanApprovals } from '../adapters/tables'

/** The Version the Athlete approved last, or null before they approved any. */
export const currentSeasonPlanOf = (
  athlete: AthleteScope
): Promise<SeasonPlanVersion | null> =>
  postgresAthletesSeasonPlans(athlete).current()

/** What the phone keeps of the Season Plan: the current one with when it was approved, and the Draft waiting, if any. */
export interface SeasonPlansNow {
  readonly current: (SeasonPlanVersion & { readonly approvedAt: Date }) | null
  /** The newest Version when it is not the current one; it can always be approved, since an approval makes a Version current. */
  readonly draft: SeasonPlanVersion | null
}

export const seasonPlansOf = async (
  athlete: AthleteScope
): Promise<SeasonPlansNow> => {
  const plans = postgresAthletesSeasonPlans(athlete)
  const current = await plans.current()
  const newest = await plans.newest()
  const draft = newest !== null && newest.id !== current?.id ? newest : null
  if (current === null) return { current: null, draft }
  const [approval] = await athlete.tx
    .select({ approvedAt: seasonPlanApprovals.approvedAt })
    .from(seasonPlanApprovals)
    .where(
      and(
        eq(seasonPlanApprovals.athleteId, athlete.athleteId),
        eq(seasonPlanApprovals.versionId, current.id)
      )
    )
  if (approval === undefined)
    throw new Error('The current Season Plan has no approval.')
  return { current: { ...current, approvedAt: approval.approvedAt }, draft }
}
