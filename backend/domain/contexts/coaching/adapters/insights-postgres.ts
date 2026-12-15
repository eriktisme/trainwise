import { and, eq, gte, isNull, or } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { InsightStore } from '../app/insights'
import type { Insight } from '../domain/insight'
import { insights } from './tables'

type Row = typeof insights.$inferSelect

export const insightOf = (row: Row): Insight => ({
  id: row.id,
  kind: row.kind,
  subject: row.subject,
  reason: row.reason,
  suggests:
    row.suggestsKind === null || row.suggestsId === null
      ? null
      : { kind: row.suggestsKind, id: row.suggestsId },
  raisedOn: row.raisedOn,
  passedOn: row.passedOn,
})

const suggesting = (insight: Pick<Insight, 'suggests'>) => ({
  suggestsKind: insight.suggests?.kind ?? null,
  suggestsId: insight.suggests?.id ?? null,
})

/** The Athlete's kept Insights, through their own scope. */
export const postgresInsights = ({
  tx,
  athleteId,
}: AthleteScope): InsightStore => ({
  keptSince: async (since) =>
    (
      await tx
        .select()
        .from(insights)
        .where(
          and(
            eq(insights.athleteId, athleteId),
            or(isNull(insights.passedOn), gte(insights.passedOn, since))
          )
        )
    ).map(insightOf),
  apply: async (changes) => {
    const mine = (id: string) =>
      and(eq(insights.athleteId, athleteId), eq(insights.id, id))
    for (const each of changes)
      if (each.change === 'raise')
        // Another Update raising it at once keeps the one it raised.
        await tx
          .insert(insights)
          .values({
            id: each.insight.id,
            athleteId,
            kind: each.insight.kind,
            subject: each.insight.subject,
            reason: each.insight.reason,
            ...suggesting(each.insight),
            raisedOn: each.insight.raisedOn,
          })
          .onConflictDoNothing()
      else if (each.change === 'pass')
        await tx
          .update(insights)
          .set({ passedOn: each.on })
          .where(mine(each.id))
      else
        await tx
          .update(insights)
          .set({
            ...suggesting(each),
            ...(each.change === 'reopen' ? { passedOn: null } : {}),
          })
          .where(mine(each.id))
  },
})

/** Dismisses one of the Athlete's Insights on every phone; one unknown or dismissed already changes nothing. */
export const dismissInsight = async (
  { tx, athleteId }: AthleteScope,
  id: string,
  at: Date
): Promise<void> => {
  await tx
    .update(insights)
    .set({ dismissedAt: at })
    .where(
      and(
        eq(insights.athleteId, athleteId),
        eq(insights.id, id),
        isNull(insights.dismissedAt)
      )
    )
}

/** Points an Insight that suggests nothing yet at the Proposal the Coach prepared for it. */
export const suggestPrepared = async (
  { tx, athleteId }: AthleteScope,
  id: string,
  proposalId: string
): Promise<void> => {
  await tx
    .update(insights)
    .set({ suggestsKind: 'proposal', suggestsId: proposalId })
    .where(
      and(
        eq(insights.athleteId, athleteId),
        eq(insights.id, id),
        isNull(insights.suggestsId)
      )
    )
}
