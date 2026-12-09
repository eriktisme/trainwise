import { and, asc, eq, gte, isNotNull, isNull, lt, sql, sum } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { CoachTurns } from '../app/ports'
import { turns } from './tables'

/** Runs work in a short transaction of its own, for the one Athlete it is bound to. */
export type AsAthlete = <T>(
  work: (athlete: AthleteScope) => Promise<T>
) => Promise<T>

// Filters by Athlete even though row-level security would too, so either alone holds.
export const postgresCoachTurns = (asAthlete: AsAthlete): CoachTurns => ({
  find: (id) =>
    asAthlete(async ({ tx, athleteId }) => {
      const [row] = await tx
        .select({
          id: turns.id,
          conversationId: turns.conversationId,
          question: turns.question,
          answer: turns.answer,
          outcome: turns.outcome,
          askedAt: turns.askedAt,
          startedAt: turns.startedAt,
        })
        .from(turns)
        .where(and(eq(turns.athleteId, athleteId), eq(turns.id, id)))
      return row ?? null
    }),
  history: (conversationId) =>
    asAthlete(async ({ tx, athleteId }) =>
      (
        await tx
          .select({ messages: turns.messages })
          .from(turns)
          .where(
            and(
              eq(turns.athleteId, athleteId),
              eq(turns.conversationId, conversationId),
              isNotNull(turns.outcome)
            )
          )
          .orderBy(asc(turns.askedAt), asc(turns.id))
      ).flatMap((row) => row.messages)
    ),
  spentSince: (from) =>
    asAthlete(async ({ tx, athleteId }) => {
      const [row] = await tx
        .select({ spent: sum(turns.costMicros) })
        .from(turns)
        .where(and(eq(turns.athleteId, athleteId), gte(turns.askedAt, from)))
      return Number(row?.spent ?? 0)
    }),
  start: (turn, staleBefore) =>
    asAthlete(async ({ tx, athleteId }) => {
      const held = await tx
        .insert(turns)
        .values({
          id: turn.id,
          athleteId,
          conversationId: turn.conversationId,
          question: turn.question,
        })
        // Takes over only the Athlete's own turn, still unanswered by a request that died.
        .onConflictDoUpdate({
          target: turns.id,
          set: { startedAt: sql`now()`, answer: '', toolCalls: [] },
          setWhere: and(
            eq(turns.athleteId, athleteId),
            isNull(turns.outcome),
            lt(turns.startedAt, staleBefore)
          ),
        })
        .returning({ id: turns.id })
      return held.length === 1
    }),
  spend: (id, micros) =>
    asAthlete(async ({ tx, athleteId }) => {
      await tx
        .update(turns)
        .set({ costMicros: sql`${turns.costMicros} + ${micros}` })
        .where(and(eq(turns.athleteId, athleteId), eq(turns.id, id)))
    }),
  finish: (id, answered) =>
    asAthlete(async ({ tx, athleteId }) => {
      await tx
        .update(turns)
        .set({
          answer: answered.answer,
          outcome: answered.outcome,
          messages: [...answered.messages],
          toolCalls: [...answered.toolCalls],
        })
        .where(and(eq(turns.athleteId, athleteId), eq(turns.id, id)))
    }),
})
