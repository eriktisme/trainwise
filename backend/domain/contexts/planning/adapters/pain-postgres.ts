import { and, eq, gte } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { AthletesPainReports } from '../app/ports'
import type { PainReport } from '../domain/pain'
import { painReports } from './tables'

const toReport = (row: typeof painReports.$inferSelect): PainReport => ({
  id: row.id,
  reportedOn: row.reportedOn,
  area: row.area,
  severity: row.severity,
  changesMovement: row.changesMovement,
})

// Filters by Athlete even though row-level security would too, so either alone holds.
export const postgresAthletesPainReports = ({
  tx,
  athleteId,
}: AthleteScope): AthletesPainReports => ({
  find: async (id) => {
    const [row] = await tx
      .select()
      .from(painReports)
      .where(and(eq(painReports.athleteId, athleteId), eq(painReports.id, id)))
    return row === undefined ? null : toReport(row)
  },
  add: async (report) => {
    await tx.insert(painReports).values({ ...report, athleteId })
  },
  since: async (day) =>
    (
      await tx
        .select()
        .from(painReports)
        .where(
          and(
            eq(painReports.athleteId, athleteId),
            gte(painReports.reportedOn, day)
          )
        )
        .orderBy(painReports.reportedOn, painReports.id)
    ).map(toReport),
})
