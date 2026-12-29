import { and, asc, desc, eq, gte, isNull, ne, sql } from 'drizzle-orm'

import type { ConsoleScope } from '@/domain/db/connection'
import type { Reason } from '@/domain/engine'

import {
  goalEvents,
  proposalAnswers,
  proposals,
  seasonPlanApprovals,
  seasonPlanDeclines,
  seasonPlanVersions,
} from '../adapters/tables'
import type { GoalEvent } from '../domain/goal-event'
import { keptIdOf } from '../domain/season-plan'

/*
 * What the support console asks, reading only the columns its role is
 * granted: never what a Version plans or what a Proposal changes, which can
 * hold health data, nor a Goal Event's name, which is the Athlete's own. Why
 * either was made is read only through the health data gate, by the last two
 * queries, under a role of its own.
 * It answers no ID of either, since one can tell what it came from.
 */

/** A Version by its dates and answers alone. */
export interface VersionStanding {
  /** `kept draft` is the Version approving the Draft before it made, to keep days already planned. */
  readonly madeBy: 'first plan' | 'draft' | 'kept draft' | 'proposal'
  readonly engineVersion: string
  readonly draftedAt: Date
  /** `kept` when approving it made a `kept draft`, and `replaced` when another Version came before an answer. */
  readonly standing:
    | 'current'
    | 'accepted'
    | 'kept'
    | 'waiting'
    | 'declined'
    | 'replaced'
  readonly answeredAt: Date | null
}

/** Every Version, newest first; the current one and the waiting Draft are those `seasonPlansOf` gives the phone. */
export const versionStandingsOf = async ({
  tx,
  athleteId,
}: ConsoleScope): Promise<VersionStanding[]> => {
  const rows = await tx
    .select({
      id: seasonPlanVersions.id,
      basedOnId: seasonPlanVersions.basedOnId,
      engineVersion: seasonPlanVersions.engineVersion,
      draftedAt: seasonPlanVersions.draftedAt,
      approvedAt: seasonPlanApprovals.approvedAt,
      declinedAt: seasonPlanDeclines.declinedAt,
      proposalId: proposalAnswers.proposalId,
    })
    .from(seasonPlanVersions)
    .leftJoin(
      seasonPlanApprovals,
      eq(seasonPlanApprovals.versionId, seasonPlanVersions.id)
    )
    .leftJoin(
      seasonPlanDeclines,
      eq(seasonPlanDeclines.versionId, seasonPlanVersions.id)
    )
    .leftJoin(
      proposalAnswers,
      eq(proposalAnswers.versionId, seasonPlanVersions.id)
    )
    .where(eq(seasonPlanVersions.athleteId, athleteId))
    .orderBy(desc(seasonPlanVersions.draftedAt), desc(seasonPlanVersions.id))
  const currentId = await currentVersionIdOf({ tx, athleteId })
  const byId = new Map(rows.map((row) => [row.id, row]))
  const keptDrafts = new Set(
    rows.map(({ id }) => keptIdOf(id)).filter((id) => byId.has(id))
  )
  return rows.map((row, index) => {
    const { id, engineVersion, draftedAt, approvedAt, declinedAt } = row
    const keptAs = byId.get(keptIdOf(id))
    const standing = (): VersionStanding['standing'] => {
      if (id === currentId) return 'current'
      if (approvedAt !== null) return 'accepted'
      if (keptAs !== undefined) return 'kept'
      if (declinedAt !== null) return 'declined'
      return index === 0 ? 'waiting' : 'replaced'
    }
    const madeBy = (): VersionStanding['madeBy'] => {
      if (row.proposalId !== null) return 'proposal'
      if (keptDrafts.has(id)) return 'kept draft'
      return row.basedOnId === null ? 'first plan' : 'draft'
    }
    return {
      madeBy: madeBy(),
      engineVersion,
      draftedAt,
      standing: standing(),
      answeredAt: approvedAt ?? keptAs?.approvedAt ?? declinedAt,
    }
  })
}

const currentVersionIdOf = async ({
  tx,
  athleteId,
}: ConsoleScope): Promise<string | null> => {
  const [current] = await tx
    .select({ id: seasonPlanApprovals.versionId })
    .from(seasonPlanApprovals)
    .where(eq(seasonPlanApprovals.athleteId, athleteId))
    .orderBy(desc(seasonPlanApprovals.approvedAt))
    .limit(1)
  return current?.id ?? null
}

/** A Proposal by its dates and answer alone. */
export interface ProposalStanding {
  readonly draftedAt: Date
  /** `waiting` counts one whose day has begun too, which the phone no longer offers, since only its changes tell. */
  readonly standing:
    | 'waiting'
    | 'accepted'
    | 'declined'
    | 'replaced or withdrawn'
  /** When the Athlete accepted or declined it; null otherwise, so no time tells one withdrawn from one replaced. */
  readonly answeredAt: Date | null
}

/** The newest Proposals, at most `limit`, newest first. Why one was withdrawn can be health data, so it reads as one replaced. */
export const proposalStandingsOf = async (
  scope: ConsoleScope,
  limit: number
): Promise<ProposalStanding[]> => {
  const { tx, athleteId } = scope
  const currentId = await currentVersionIdOf(scope)
  const rows = await tx
    .select({
      draftedAt: proposals.draftedAt,
      draftedAgainstId: proposals.draftedAgainstId,
      answer: proposalAnswers.answer,
      answeredAt: proposalAnswers.answeredAt,
    })
    .from(proposals)
    .leftJoin(proposalAnswers, eq(proposalAnswers.proposalId, proposals.id))
    .where(eq(proposals.athleteId, athleteId))
    .orderBy(desc(proposals.draftedAt), desc(proposals.id))
    .limit(limit)
  return rows.map(({ draftedAt, draftedAgainstId, answer, answeredAt }) => {
    if (answer === 'approved')
      return { draftedAt, standing: 'accepted', answeredAt }
    if (answer === 'declined')
      return { draftedAt, standing: 'declined', answeredAt }
    const waits = answer === null && draftedAgainstId === currentId
    return {
      draftedAt,
      standing: waits ? 'waiting' : 'replaced or withdrawn',
      answeredAt: null,
    }
  })
}

/** An answer the Athlete gave to a Proposal. */
export interface ProposalAnswered {
  readonly answer: 'accepted' | 'declined'
  readonly answeredAt: Date
}

/** The newest answers to Proposals, at most `limit`, newest first, however long ago each was drafted; one withdrawn is no answer of the Athlete's. */
export const proposalAnswersOf = async (
  { tx, athleteId }: ConsoleScope,
  limit: number
): Promise<ProposalAnswered[]> => {
  const rows = await tx
    .select({
      answer: proposalAnswers.answer,
      answeredAt: proposalAnswers.answeredAt,
    })
    .from(proposals)
    .innerJoin(proposalAnswers, eq(proposalAnswers.proposalId, proposals.id))
    .where(
      and(
        eq(proposals.athleteId, athleteId),
        ne(proposalAnswers.answer, 'withdrawn')
      )
    )
    .orderBy(desc(proposalAnswers.answeredAt), desc(proposals.id))
    .limit(limit)
  return rows.map(({ answer, answeredAt }) => ({
    answer: answer === 'approved' ? 'accepted' : 'declined',
    answeredAt,
  }))
}

/** The Goal Events on `from` or later, soonest first. */
export const goalEventDatesFrom = (
  { tx, athleteId }: ConsoleScope,
  from: string
): Promise<
  Pick<GoalEvent, 'id' | 'date' | 'sport' | 'distanceMeters' | 'priority'>[]
> =>
  tx
    .select({
      id: goalEvents.id,
      date: goalEvents.date,
      sport: goalEvents.sport,
      distanceMeters: goalEvents.distanceMeters,
      priority: goalEvents.priority,
    })
    .from(goalEvents)
    .where(
      and(
        eq(goalEvents.athleteId, athleteId),
        gte(goalEvents.date, from),
        isNull(goalEvents.removedAt)
      )
    )
    .orderBy(asc(goalEvents.date), asc(goalEvents.id))

/** A Version or Proposal by when it was drafted, with the reasons it carries. */
export interface Reasoned {
  readonly draftedAt: Date
  readonly reasons: readonly Reason[]
}

/** The trade-offs of the newest Versions, at most `limit`, in the order of `versionStandingsOf`. */
export const versionTradeOffsOf = (
  { tx, athleteId }: ConsoleScope,
  limit: number
): Promise<Reasoned[]> =>
  tx
    .select({
      draftedAt: seasonPlanVersions.draftedAt,
      reasons: sql<
        readonly Reason[]
      >`coalesce(${seasonPlanVersions.plan}->'tradeOffs', '[]')`,
    })
    .from(seasonPlanVersions)
    .where(eq(seasonPlanVersions.athleteId, athleteId))
    .orderBy(desc(seasonPlanVersions.draftedAt), desc(seasonPlanVersions.id))
    .limit(limit)

/** Why each of the newest Proposals was made, at most `limit`, in the order of `proposalStandingsOf`. */
export const proposalReasonsOf = (
  { tx, athleteId }: ConsoleScope,
  limit: number
): Promise<Reasoned[]> =>
  tx
    .select({ draftedAt: proposals.draftedAt, reasons: proposals.reasons })
    .from(proposals)
    .where(eq(proposals.athleteId, athleteId))
    .orderBy(desc(proposals.draftedAt), desc(proposals.id))
    .limit(limit)
