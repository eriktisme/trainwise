import { and, desc, eq, inArray, sql } from 'drizzle-orm'

import type { PlannedDay } from '@/domain/contexts/training'
import type {
  AthleteScope,
  ConsoleScope,
  Transaction,
} from '@/domain/db/connection'
import type { SeasonPlan, Workout } from '@/domain/engine'

import { seasonPlanApprovals, seasonPlanVersions } from '../adapters/tables'
import type { DayPlanned } from '../domain/season-plan'
import {
  daysDecidedBy,
  keyedWorkoutsOf,
  plannedDaysOf,
} from '../domain/workouts'

/*
 * The days from `from` to `until`, both included, that an approved Season
 * Plan covers, each with its Workouts. The Version approved last decides
 * every day from its first on, so a later Goal Event moved earlier leaves
 * no Workouts after the new plan's end. A day before it keeps the Version
 * that decided it then, so approving a Draft leaves the days before its
 * first as they were planned.
 */
export const workoutsPlannedBetween = async (
  athlete: AthleteScope | ConsoleScope,
  from: string,
  until: string
): Promise<PlannedDay[]> =>
  (await plansDeciding(athlete, from, until))
    .flatMap(({ plan, from: first, until: last }) =>
      plannedDaysOf(athlete.athleteId, plan, first, last)
    )
    .toSorted((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))

/** The Workouts an approved Season Plan has on `day`, as the Training Engine planned them; none on a rest day or one no plan covers. */
export const engineWorkoutsOn = async (
  athlete: AthleteScope,
  day: string
): Promise<Workout[]> =>
  (await plansDeciding(athlete, day, day)).flatMap(({ plan }) =>
    keyedWorkoutsOf(plan)
      .map(({ workout }) => workout)
      .filter((workout) => workout.date === day)
  )

/** The days from `from` to `until`, both included, that an approved Season Plan covers, each with its Workouts as the engine planned them and their keys. */
export const daysPlannedBetween = async (
  athlete: AthleteScope,
  from: string,
  until: string
): Promise<DayPlanned[]> =>
  (await plansDeciding(athlete, from, until)).flatMap(
    ({ plan, from: first, until: last }) => {
      const keyed = keyedWorkoutsOf(plan)
      // The days the plan covers, rest days included, as plannedDaysOf reads them.
      return plannedDaysOf(athlete.athleteId, plan, first, last).map(
        ({ date }) => ({
          date,
          workouts: keyed.filter(({ workout }) => workout.date === date),
        })
      )
    }
  )

/** Each approved Version that decides some of the days from `from` to `until`, with the days it decides. */
export const plansDeciding = async (
  { tx, athleteId }: AthleteScope | ConsoleScope,
  from: string,
  until: string
): Promise<{ plan: SeasonPlan; from: string; until: string }[]> => {
  // Only each Version's first and last day at first, since a whole plan is large.
  const approved = await tx
    .select({
      id: seasonPlanVersions.id,
      startsOn: sql<string>`${seasonPlanVersions.plan}->>'startsOn'`,
      endsOn: sql<
        string | null
      >`${seasonPlanVersions.plan}->'phases'->-1->>'endsOn'`,
    })
    .from(seasonPlanApprovals)
    .innerJoin(
      seasonPlanVersions,
      eq(seasonPlanVersions.id, seasonPlanApprovals.versionId)
    )
    .where(
      and(
        eq(seasonPlanVersions.athleteId, athleteId),
        eq(seasonPlanApprovals.athleteId, athleteId)
      )
    )
    .orderBy(desc(seasonPlanApprovals.approvedAt))
  const decided = daysDecidedBy(approved, from, until)
  if (decided.length === 0) return []
  const plans = new Map(
    (
      await tx
        .select({ id: seasonPlanVersions.id, plan: seasonPlanVersions.plan })
        .from(seasonPlanVersions)
        .where(
          and(
            eq(seasonPlanVersions.athleteId, athleteId),
            inArray(
              seasonPlanVersions.id,
              decided.map((version) => version.id)
            )
          )
        )
    ).map((row) => [row.id, row.plan])
  )
  return decided.flatMap((version) => {
    const plan = plans.get(version.id)
    return plan === undefined
      ? []
      : [{ plan, from: version.from, until: version.until }]
  })
}

/** Every real Athlete who has approved a Season Plan; run as trainwise_jobs, which reads of planning only that. */
export const athletesWithApprovedPlans = async (
  tx: Transaction
): Promise<string[]> =>
  (
    await tx
      .selectDistinct({ athleteId: seasonPlanApprovals.athleteId })
      .from(seasonPlanApprovals)
  ).map((row) => row.athleteId)
