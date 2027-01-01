import type { CoachTurn } from '@repo/contracts'
import { and, asc, eq, gt, isNotNull, isNull, or } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import { turns } from '../adapters/tables'
import { turnForPhone } from '../domain/turn'

/** Where a reader stopped among an Athlete's settled turns: the number of the last one it was given. */
export type SettledPosition = number

export interface SettledTurns {
  /** Turns settled after the position, in the order they settled. */
  readonly turns: readonly CoachTurn[]
  /** The number of the last turn on this page, or `after` when there were none. */
  readonly position: SettledPosition | null
  readonly hasMore: boolean
}

/** Up to `limit` of the Athlete's turns settled after `after`, for an Update. */
export const coachTurnsSettledAfter = async (
  { tx, athleteId }: AthleteScope,
  after: SettledPosition | null,
  limit: number
): Promise<SettledTurns> => {
  const rows = await tx
    .select({
      id: turns.id,
      conversationId: turns.conversationId,
      askedAt: turns.askedAt,
      question: turns.question,
      answer: turns.answer,
      outcome: turns.outcome,
      stoppedAt: turns.stoppedAt,
      toolCalls: turns.toolCalls,
      settledSeq: turns.settledSeq,
      insightId: turns.insightId,
      activityId: turns.activityId,
    })
    .from(turns)
    .where(
      and(
        eq(turns.athleteId, athleteId),
        isNotNull(turns.outcome),
        isNotNull(turns.settledSeq),
        // A deleted Conversation's are erased, and the Update's list of deleted ones tells a phone to drop them.
        isNull(turns.erasedAt),
        // One the Coach took unasked reaches the phone only once it answered, since the Athlete never asked for it; a Workout Review the Spend Cap stopped comes too, so the Activity can say so.
        or(
          and(isNull(turns.insightId), isNull(turns.activityId)),
          eq(turns.outcome, 'answered'),
          and(isNotNull(turns.activityId), eq(turns.outcome, 'over cap'))
        ),
        after === null ? undefined : gt(turns.settledSeq, after)
      )
    )
    .orderBy(asc(turns.settledSeq))
    .limit(limit + 1)
  const page = rows.slice(0, limit)
  return {
    turns: page.flatMap(({ outcome, ...turn }) =>
      outcome === null ? [] : [turnForPhone({ ...turn, outcome })]
    ),
    position: page.at(-1)?.settledSeq ?? after,
    hasMore: rows.length > limit,
  }
}
