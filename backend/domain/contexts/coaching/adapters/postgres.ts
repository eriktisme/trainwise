import { and, asc, eq, inArray, isNotNull, isNull, lt, sql } from 'drizzle-orm'

import type { AthleteScope, JobsConnection } from '@/domain/db/connection'

import type {
  BatchSend,
  CoachBatches,
  CoachTurns,
  LostSends,
} from '../app/ports'
import { spendSince } from '../queries/spend'
import { batches, lostSends, turns } from './tables'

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
      tx
        .select({ startedAt: turns.startedAt, messages: turns.messages })
        .from(turns)
        .where(
          and(
            eq(turns.athleteId, athleteId),
            eq(turns.conversationId, conversationId),
            isNotNull(turns.outcome),
            // A message asked after its Conversation was deleted starts afresh.
            isNull(turns.erasedAt)
          )
        )
        // As they settled, so a turn answered late joins the end and never rewrites what earlier ones were sent; only a turn old code settled during the deploy that added the numbering has none, and it comes first.
        .orderBy(
          sql`${turns.settledSeq} asc nulls first`,
          asc(turns.askedAt),
          asc(turns.id)
        )
    ),
  spendSince: (monthStart) =>
    asAthlete((athlete) => spendSince(athlete, monthStart)),
  start: (turn, staleBefore) =>
    asAthlete(async ({ tx, athleteId }) => {
      const added = await tx
        .insert(turns)
        .values({
          id: turn.id,
          athleteId,
          conversationId: turn.conversationId,
          question: turn.question,
          insightId: turn.insightId ?? null,
          activityId: turn.activityId ?? null,
          startedAt: turn.startedAt,
        })
        .onConflictDoNothing()
        .returning({ id: turns.id })
      if (added.length === 1) return true
      // An update, not ON CONFLICT DO UPDATE, so another Athlete's turn is simply not seen rather than an error.
      const taken = await tx
        .update(turns)
        .set({
          startedAt: turn.startedAt,
          answer: '',
          toolCalls: [],
          stoppedAt: null,
          // The request that died never ended its call, so the most it held stays spent.
          costMicros: sql`${turns.costMicros} + ${turns.heldMicros}`,
          heldMicros: 0,
        })
        .where(
          and(
            eq(turns.athleteId, athleteId),
            eq(turns.id, turn.id),
            isNull(turns.outcome),
            lt(turns.startedAt, staleBefore)
          )
        )
        .returning({ id: turns.id })
      return taken.length === 1
    }),
  hold: (id, micros) =>
    asAthlete(async ({ tx, athleteId }) => {
      const held = await tx
        .update(turns)
        .set({ heldMicros: micros })
        .where(
          and(
            eq(turns.athleteId, athleteId),
            eq(turns.id, id),
            isNull(turns.stoppedAt)
          )
        )
        .returning({ id: turns.id })
      return held.length === 1
    }),
  stop: (id) =>
    asAthlete(async ({ tx, athleteId }) => {
      const stopped = await tx
        .update(turns)
        .set({ stoppedAt: sql`coalesce(${turns.stoppedAt}, now())` })
        .where(
          and(
            eq(turns.athleteId, athleteId),
            eq(turns.id, id),
            isNull(turns.outcome),
            isNull(turns.insightId),
            isNull(turns.activityId)
          )
        )
        .returning({ id: turns.id })
      return stopped.length === 1
    }),
  spend: (id, micros) =>
    asAthlete(async ({ tx, athleteId }) => {
      await tx
        .update(turns)
        .set({
          costMicros: sql`${turns.costMicros} + ${micros}`,
          heldMicros: 0,
        })
        .where(and(eq(turns.athleteId, athleteId), eq(turns.id, id)))
    }),
  progress: (id) =>
    asAthlete(async ({ tx, athleteId }) => {
      const [row] = await tx
        .select({
          question: turns.question,
          startedAt: turns.startedAt,
          messages: turns.messages,
          toolCalls: turns.toolCalls,
        })
        .from(turns)
        .where(
          and(
            eq(turns.athleteId, athleteId),
            eq(turns.id, id),
            isNull(turns.outcome)
          )
        )
      return row ?? null
    }),
  keep: (id, messages, toolCalls) =>
    asAthlete(async ({ tx, athleteId }) => {
      await tx
        .update(turns)
        .set({ messages: [...messages], toolCalls: [...toolCalls] })
        .where(
          and(
            eq(turns.athleteId, athleteId),
            eq(turns.id, id),
            isNull(turns.outcome)
          )
        )
    }),
  reply: (id, messages, micros) =>
    asAthlete(async ({ tx, athleteId }) => {
      await tx
        .update(turns)
        .set({
          messages: [...messages],
          costMicros: sql`${turns.costMicros} + ${micros}`,
          heldMicros: 0,
        })
        .where(
          and(
            eq(turns.athleteId, athleteId),
            eq(turns.id, id),
            isNull(turns.outcome)
          )
        )
    }),
  finish: ({ id, startedAt }, answered) =>
    asAthlete(async ({ tx, athleteId }) => {
      // One turn of an Athlete settles at a time, so the numbers follow the order they commit in and an Update never passes one still committing.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`coaching.turns ${athleteId}`}, 0))`
      )
      // Locked, so a Stop lands either before this read or after the turn settled, never between.
      const [turn] = await tx
        .select({ stoppedAt: turns.stoppedAt })
        .from(turns)
        .where(and(eq(turns.athleteId, athleteId), eq(turns.id, id)))
        .for('update')
      if (answered.outcome === 'answered' && turn?.stoppedAt != null)
        return false
      await tx
        .update(turns)
        .set({
          answer: answered.answer,
          outcome: answered.outcome,
          messages: [...answered.messages],
          toolCalls: [...answered.toolCalls],
          settledSeq: sql`(select coalesce(max(settled.settled_seq), 0) + 1 from coaching.turns as settled where settled.athlete_id = ${athleteId})`,
        })
        .where(
          and(
            eq(turns.athleteId, athleteId),
            eq(turns.id, id),
            isNull(turns.outcome),
            // The request's own start, written by it to the millisecond, so a request whose turn was taken over finishes nothing.
            eq(turns.startedAt, startedAt)
          )
        )
      return true
    }),
})

export const postgresCoachBatches = (asAthlete: AsAthlete): CoachBatches => {
  const sendOf = (athleteId: string, { turnId, call, attempt }: BatchSend) =>
    and(
      eq(batches.athleteId, athleteId),
      eq(batches.turnId, turnId),
      eq(batches.call, call),
      eq(batches.attempt, attempt)
    )
  const columns = {
    turnId: batches.turnId,
    call: batches.call,
    attempt: batches.attempt,
    id: batches.id,
    sentAt: batches.sentAt,
  }
  return {
    sent: (send) =>
      asAthlete(async ({ tx, athleteId }) => {
        const [row] = await tx
          .select(columns)
          .from(batches)
          .where(sendOf(athleteId, send))
        return row
      }),
    sending: (send) =>
      asAthlete(async ({ tx, athleteId }) => {
        // Sent again only once no batch was found for the last try, so its window starts anew.
        await tx
          .insert(batches)
          .values({ ...send, athleteId })
          .onConflictDoUpdate({
            target: [batches.turnId, batches.call, batches.attempt],
            set: { sentAt: sql`now()` },
            setWhere: isNull(batches.id),
          })
      }),
    keep: (send, id) =>
      asAthlete(
        async ({ tx, athleteId }) =>
          (
            await tx
              .update(batches)
              .set({ id })
              .where(sendOf(athleteId, send))
              .returning({ id: batches.id })
          ).length === 1
      ),
    forget: (send) =>
      asAthlete(async ({ tx, athleteId }) => {
        await tx.delete(batches).where(sendOf(athleteId, send))
      }),
    lose: (sent, customId) =>
      asAthlete(async ({ tx, athleteId }) => {
        await tx
          .insert(lostSends)
          .values({ customId, athleteId, sentAt: sent.sentAt })
          .onConflictDoNothing()
        await tx.delete(batches).where(sendOf(athleteId, sent))
      }),
    of: (turnId) =>
      asAthlete(({ tx, athleteId }) =>
        tx
          .select(columns)
          .from(batches)
          .where(
            and(
              eq(batches.athleteId, athleteId),
              turnId === undefined ? undefined : eq(batches.turnId, turnId)
            )
          )
      ),
  }
}

/**
 * The lost sends, for the hourly sweep, across Athletes, as the role that
 * forgets erased Users: trainwise_jobs only reads, and never an Athlete no
 * longer there. It sees only those whose send could no longer make a batch.
 */
export const postgresLostSends = (connection: JobsConnection): LostSends => ({
  all: () =>
    connection.acrossAthletes(async (tx) => {
      await tx.execute(sql`set local role trainwise_erasure`)
      return tx
        .select({ customId: lostSends.customId, sentAt: lostSends.sentAt })
        .from(lostSends)
    }),
  drop: async (customIds) => {
    if (customIds.length === 0) return
    await connection.acrossAthletes(async (tx) => {
      await tx.execute(sql`set local role trainwise_erasure`)
      await tx
        .delete(lostSends)
        .where(inArray(lostSends.customId, [...customIds]))
    })
  },
})
