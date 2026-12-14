import { and, desc, eq, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'
import { rememberedPerTransaction } from '@/domain/db/remembered'

import type { AthletesSeasonPlans } from '../app/ports'
import type { SeasonPlanVersion } from '../domain/season-plan'
import { seasonPlanApprovals, seasonPlanVersions } from './tables'

type Row = typeof seasonPlanVersions.$inferSelect

const toVersion = (row: Row): SeasonPlanVersion => ({
  id: row.id,
  basedOnId: row.basedOnId,
  engineVersion: row.engineVersion,
  input: row.engineInput,
  plan: row.plan,
  ...(row.keptUntil === null ? {} : { keptUntil: row.keptUntil }),
  draftedAt: row.draftedAt,
})

// Keeps one Athlete's advisory locks apart from any other use of them.
const LOCK_SPACE = 26

// An Update reads the current Version four times; taking the lock forgets it, since a Version approved meanwhile is then visible.
const rememberedCurrent = rememberedPerTransaction<SeasonPlanVersion | null>()

// Filters by Athlete even though row-level security would too, so either alone holds.
export const postgresAthletesSeasonPlans = (
  scope: AthleteScope
): AthletesSeasonPlans => {
  const { tx, athleteId } = scope
  const theirs = eq(seasonPlanVersions.athleteId, athleteId)
  return {
    lock: async () => {
      rememberedCurrent.forget(athleteId)
      await tx.execute(
        sql`select pg_advisory_xact_lock(${LOCK_SPACE}, hashtext(${athleteId}))`
      )
    },
    find: async (id) => {
      const [row] = await tx
        .select()
        .from(seasonPlanVersions)
        .where(and(theirs, eq(seasonPlanVersions.id, id)))
      return row === undefined ? null : toVersion(row)
    },
    current: () =>
      rememberedCurrent.read(scope, async () => {
        const [row] = await tx
          .select({ version: seasonPlanVersions })
          .from(seasonPlanApprovals)
          .innerJoin(
            seasonPlanVersions,
            eq(seasonPlanVersions.id, seasonPlanApprovals.versionId)
          )
          .where(and(theirs, eq(seasonPlanApprovals.athleteId, athleteId)))
          .orderBy(desc(seasonPlanApprovals.approvedAt))
          .limit(1)
        return row === undefined ? null : toVersion(row.version)
      }),
    newest: async () => {
      const [row] = await tx
        .select()
        .from(seasonPlanVersions)
        .where(theirs)
        .orderBy(
          desc(seasonPlanVersions.draftedAt),
          desc(seasonPlanVersions.id)
        )
        .limit(1)
      return row === undefined ? null : toVersion(row)
    },
    add: async (version) => {
      await tx.insert(seasonPlanVersions).values({
        id: version.id,
        athleteId,
        basedOnId: version.basedOnId,
        engineVersion: version.engineVersion,
        engineInput: version.input,
        plan: version.plan,
        keptUntil: version.keptUntil ?? null,
        draftedAt: sql`clock_timestamp()`,
      })
    },
    approve: async (id) => {
      rememberedCurrent.forget(athleteId)
      await tx.insert(seasonPlanApprovals).values({
        versionId: id,
        athleteId,
        approvedAt: sql`clock_timestamp()`,
      })
    },
  }
}
