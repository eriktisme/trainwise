import { and, desc, eq, lt, notExists, sql } from 'drizzle-orm'

import { type NoAccess, whyNoAccess } from '@/domain/contexts/athletes'
import type { AthleteScope } from '@/domain/db/connection'
import type { LaunchSettings } from '@/domain/platform/launch'

import {
  daysBefore,
  type SeasonPlanVersion,
  withPastDays,
} from '../domain/season-plan'
import {
  type InputChange,
  inputChanges,
  sameChange,
} from '../domain/input-changes'
import { postgresAthletesSeasonPlans } from '../adapters/season-plans-postgres'
import {
  proposalAnswers,
  seasonPlanApprovals,
  seasonPlanDeclines,
  seasonPlanVersions,
} from '../adapters/tables'
import { plansDeciding } from './workouts'

/** The Version the Athlete approved last, or null before they approved any. */
export const currentSeasonPlanOf = (
  athlete: AthleteScope
): Promise<SeasonPlanVersion | null> =>
  postgresAthletesSeasonPlans(athlete).current()

/** Why the Athlete's plan stays as it is without access, or undefined while it may change; until they approve a first Season Plan nothing holds back setting one up. */
export const whyPlanStays = async (
  athlete: AthleteScope,
  launch: LaunchSettings
): Promise<NoAccess | undefined> => {
  const why = await whyNoAccess(athlete, launch)
  return why === undefined || (await currentSeasonPlanOf(athlete)) === null
    ? undefined
    : why
}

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

/** A Draft as the phone shows it: what the Athlete changed since the plan it was drafted on, each marked when they declined it before. */
export type DraftNow = SeasonPlanVersion & {
  readonly changes: readonly (InputChange & {
    readonly declinedBefore: boolean
  })[]
}

/** What the phone keeps of the Season Plan: the current one, its past days included, with when it was approved, and the Draft waiting, if any. */
export interface SeasonPlansNow {
  readonly current: (SeasonPlanVersion & { readonly approvedAt: Date }) | null
  /** The newest Version when it is neither the current one nor declined; it can always be approved, since an approval makes a Version current. */
  readonly draft: DraftNow | null
}

/**
 * The Version drafted last before this one that a Proposal's approval did
 * not make, when the Athlete declined it: the Draft whose changes this one
 * offers again.
 */
const declinedJustBefore = async (
  athlete: AthleteScope,
  draft: SeasonPlanVersion
): Promise<SeasonPlanVersion | null> => {
  const [row] = await athlete.tx
    .select({
      id: seasonPlanVersions.id,
      declined: seasonPlanDeclines.versionId,
    })
    .from(seasonPlanVersions)
    .leftJoin(
      seasonPlanDeclines,
      eq(seasonPlanDeclines.versionId, seasonPlanVersions.id)
    )
    .where(
      and(
        eq(seasonPlanVersions.athleteId, athlete.athleteId),
        // Compared in SQL, since a JavaScript Date drops the microseconds Postgres orders by.
        lt(
          seasonPlanVersions.draftedAt,
          sql`(select ${seasonPlanVersions.draftedAt} from ${seasonPlanVersions} where ${seasonPlanVersions.id} = ${draft.id})`
        ),
        notExists(
          athlete.tx
            .select({ id: proposalAnswers.proposalId })
            .from(proposalAnswers)
            .where(eq(proposalAnswers.versionId, seasonPlanVersions.id))
        )
      )
    )
    .orderBy(desc(seasonPlanVersions.draftedAt), desc(seasonPlanVersions.id))
    .limit(1)
  if (row === undefined || row.declined === null) return null
  return postgresAthletesSeasonPlans(athlete).find(row.id)
}

/** What a Draft was made from: the changes since the Version it was drafted on, so the Athlete knows why it waits. */
const draftNow = async (
  athlete: AthleteScope,
  draft: SeasonPlanVersion
): Promise<DraftNow> => {
  const plans = postgresAthletesSeasonPlans(athlete)
  const base =
    draft.basedOnId === null ? null : await plans.find(draft.basedOnId)
  if (base === null) return { ...draft, changes: [] }
  const earlier = await declinedJustBefore(athlete, draft)
  const earlierBase =
    earlier?.basedOnId == null ? null : await plans.find(earlier.basedOnId)
  const declined =
    earlier === null || earlierBase === null
      ? []
      : inputChanges(earlierBase.input, earlier.input)
  return {
    ...draft,
    changes: inputChanges(base.input, draft.input).map((change) => ({
      ...change,
      declinedBefore: declined.some((each) => sameChange(each, change)),
    })),
  }
}

export const seasonPlansOf = async (
  athlete: AthleteScope
): Promise<SeasonPlansNow> => {
  const plans = postgresAthletesSeasonPlans(athlete)
  const current = await plans.current()
  const newest = await plans.newest()
  const waiting =
    newest !== null &&
    newest.id !== current?.id &&
    (await plans.declinedAt(newest.id)) === null
      ? newest
      : null
  const draft = waiting === null ? null : await draftNow(athlete, waiting)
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
