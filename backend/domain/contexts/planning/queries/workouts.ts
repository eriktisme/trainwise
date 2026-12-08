import { and, desc, eq, inArray, sql } from 'drizzle-orm'

import type { PlannedDay } from '@/domain/contexts/training'
import type { AthleteScope } from '@/domain/db/connection'

import { seasonPlanApprovals, seasonPlanVersions } from '../adapters/tables'
import { plannedDaysOf } from '../domain/workouts'

/*
 * The days from `from` to `until`, both included, that an approved Season
 * Plan covers, each with its Workouts. A day's Workouts come from the
 * Version approved last among those that cover it, so a Draft approved
 * today, which starts today, leaves the days before it as they were planned.
 */
export const workoutsPlannedBetween = async (
  { tx, athleteId }: AthleteScope,
  from: string,
  until: string
): Promise<PlannedDay[]> => {
  // Only each Version's first and last day at first, since a whole plan is large.
  const approved = await tx
    .select({
      id: seasonPlanVersions.id,
      startsOn: sql<string>`${seasonPlanVersions.plan}->>'startsOn'`,
      endsOn: sql<string>`${seasonPlanVersions.plan}->'phases'->-1->>'endsOn'`,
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
  // The Versions that plan at least one day no later approval covers.
  const claimed: { id: string; from: string; until: string }[] = []
  for (const version of approved) {
    const first = version.startsOn > from ? version.startsOn : from
    const last =
      (version.endsOn ?? version.startsOn) < until
        ? (version.endsOn ?? version.startsOn)
        : until
    if (first > last) continue
    const hidden = claimed.some(
      (later) => later.from <= first && later.until >= last
    )
    if (!hidden) claimed.push({ id: version.id, from: first, until: last })
  }
  if (claimed.length === 0) return []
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
              claimed.map((version) => version.id)
            )
          )
        )
    ).map((row) => [row.id, row.plan])
  )
  const days = new Map<string, PlannedDay>()
  for (const version of claimed) {
    const plan = plans.get(version.id)
    if (plan === undefined) continue
    for (const day of plannedDaysOf(
      version.id,
      plan,
      version.from,
      version.until
    ))
      if (!days.has(day.date)) days.set(day.date, day)
  }
  return [...days.values()].toSorted((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0
  )
}
