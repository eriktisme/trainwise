import { and, eq } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import {
  daysBefore,
  type SeasonPlanVersion,
  withPastDays,
} from '../domain/season-plan'
import { postgresAthletesSeasonPlans } from '../adapters/season-plans-postgres'
import { seasonPlanApprovals } from '../adapters/tables'
import { plansDeciding } from './workouts'

/** The Version the Athlete approved last, or null before they approved any. */
export const currentSeasonPlanOf = (
  athlete: AthleteScope
): Promise<SeasonPlanVersion | null> =>
  postgresAthletesSeasonPlans(athlete).current()

// Before any plan TrainWise could hold, so every earlier Version that decides a day counts.
const EVER = '0001-01-01'

/**
 * The Version's plan with each day before its first as the Version current
 * then planned it, as `withPastDays` makes it, for what shows the Athlete
 * their plan; a change to the plan is still made to the Version itself.
 */
export const withPastDaysOf = async <V extends SeasonPlanVersion>(
  athlete: AthleteScope,
  version: V
): Promise<V> => {
  const earlier = await plansDeciding(
    athlete,
    EVER,
    daysBefore(version.plan.startsOn, 1)
  )
  return { ...version, plan: withPastDays(version.plan, earlier) }
}

/** The current Season Plan as the Athlete has it, its past days included, or null before they approved any. */
export const seasonPlanWithPastOf = async (
  athlete: AthleteScope
): Promise<SeasonPlanVersion | null> => {
  const current = await currentSeasonPlanOf(athlete)
  return current === null ? null : withPastDaysOf(athlete, current)
}

/** What the phone keeps of the Season Plan: the current one, its past days included, with when it was approved, and the Draft waiting, if any. */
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
  return {
    current: await withPastDaysOf(athlete, {
      ...current,
      approvedAt: approval.approvedAt,
    }),
    draft,
  }
}
