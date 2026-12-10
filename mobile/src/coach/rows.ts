import type { CoachTurn } from '@repo/contracts'
import { asc, desc, eq } from 'drizzle-orm'

import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

import type { TurnRow } from './turn'

export const COACH_TABLES = [schema.coachTurns]

/** Adds or replaces each settled turn an Update brought, by its ID, over the phone's own copy. */
export const storeCoachTurns = (
  tx: PhoneDatabase,
  turns: readonly CoachTurn[]
): void => {
  for (const turn of turns) {
    const row = {
      conversationId: turn.conversationId,
      askedAt: new Date(turn.askedAt),
      question: turn.question,
      answer: turn.answer,
      outcome: turn.outcome,
      tools: turn.tools,
      proposalIds: turn.proposalIds,
    }
    tx.insert(schema.coachTurns)
      .values({ id: turn.id, ...row })
      .onConflictDoUpdate({ target: schema.coachTurns.id, set: row })
      .run()
  }
}

/** Keeps a message as sent, or starts it over when sent again, with nothing of its answer yet. */
export const startTurn = (
  db: PhoneDatabase,
  turn: Pick<TurnRow, 'id' | 'conversationId' | 'question' | 'askedAt'>
): TurnRow => {
  const row: TurnRow = {
    ...turn,
    answer: '',
    outcome: null,
    tools: [],
    proposalIds: [],
    resumesOn: null,
  }
  const { answer, outcome, tools, proposalIds, resumesOn } = row
  db.insert(schema.coachTurns)
    .values(row)
    .onConflictDoUpdate({
      target: schema.coachTurns.id,
      set: { answer, outcome, tools, proposalIds, resumesOn },
    })
    .run()
  return row
}

/** Writes what has arrived of a turn's answer. */
export const writeTurn = (db: PhoneDatabase, turn: TurnRow): void => {
  const { id, answer, outcome, tools, proposalIds, resumesOn } = turn
  db.update(schema.coachTurns)
    .set({ answer, outcome, tools, proposalIds, resumesOn })
    .where(eq(schema.coachTurns.id, id))
    .run()
}

/** A Conversation's turns, oldest first. */
export const readConversation = (
  db: PhoneDatabase,
  conversationId: string
): TurnRow[] =>
  db
    .select()
    .from(schema.coachTurns)
    .where(eq(schema.coachTurns.conversationId, conversationId))
    .orderBy(asc(schema.coachTurns.askedAt), asc(schema.coachTurns.id))
    .all()

/** Every message's Conversation, text and time, for the list of Conversations. */
export const readMessages = (db: PhoneDatabase) =>
  db
    .select({
      conversationId: schema.coachTurns.conversationId,
      question: schema.coachTurns.question,
      askedAt: schema.coachTurns.askedAt,
    })
    .from(schema.coachTurns)
    .all()

/** The Athlete's newest message to the Coach, which says whether this month's limit was reached. */
export const readNewestTurn = (db: PhoneDatabase): TurnRow | undefined =>
  db
    .select()
    .from(schema.coachTurns)
    .orderBy(desc(schema.coachTurns.askedAt))
    .limit(1)
    .get()
