import type { CoachTurn } from '@repo/contracts'
import { and, asc, desc, eq, isNull, or, sql } from 'drizzle-orm'

import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

import type { TurnRow } from './turn'

export const COACH_TABLES = [schema.coachTurns]

// A Workout Review the Spend Cap stopped is said on its Activity only, so the Coach tab never reads as unable to answer.
const shownInCoach = or(
  isNull(schema.coachTurns.activityId),
  sql`coalesce(${schema.coachTurns.outcome}, '') <> 'over cap'`
)

export const CONVERSATION_TABLES = [schema.conversations]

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
      outcome: turn.stopped ? ('stopped' as const) : turn.outcome,
      tools: turn.tools,
      proposalIds: turn.proposalIds,
      painDrafts: turn.painDrafts,
      timeOffDrafts: turn.timeOffDrafts,
      card: turn.card,
      insightId: turn.insightId,
      activityId: turn.activityId,
    }
    tx.insert(schema.coachTurns)
      .values({ id: turn.id, ...row })
      .onConflictDoUpdate({ target: schema.coachTurns.id, set: row })
      .run()
  }
}

/**
 * Keeps a message as sent, or starts it over when sent again. A resent
 * message keeps the tools, Proposals and Pain Reports already kept for it, since the API
 * replays a settled turn's answer without them.
 */
export const startTurn = (
  db: PhoneDatabase,
  turn: Pick<TurnRow, 'id' | 'conversationId' | 'question' | 'askedAt'>
): TurnRow => {
  const restart = { answer: '', outcome: null, resumesOn: null }
  return db
    .insert(schema.coachTurns)
    .values({
      ...turn,
      ...restart,
      tools: [],
      proposalIds: [],
      painDrafts: [],
      painAnswers: {},
      timeOffDrafts: [],
      timeOffAnswers: {},
      card: null,
    })
    .onConflictDoUpdate({ target: schema.coachTurns.id, set: restart })
    .returning()
    .get()
}

/** Writes what has arrived of a turn's answer, unless it has settled meanwhile, such as from an Update. */
export const writeTurn = (db: PhoneDatabase, turn: TurnRow): void => {
  const {
    id,
    answer,
    outcome,
    tools,
    proposalIds,
    painDrafts,
    timeOffDrafts,
    card,
    resumesOn,
  } = turn
  db.update(schema.coachTurns)
    .set({
      answer,
      outcome,
      tools,
      proposalIds,
      painDrafts,
      timeOffDrafts,
      card,
      resumesOn,
    })
    .where(and(eq(schema.coachTurns.id, id), isNull(schema.coachTurns.outcome)))
    .run()
}

/** Settles a turn that ends with none of its answer, unless it settled meanwhile. */
export const endTurn = (
  db: PhoneDatabase,
  id: string,
  outcome: 'stopped' | 'dropped'
): void => {
  db.update(schema.coachTurns)
    .set({ outcome, answer: '', card: null })
    .where(and(eq(schema.coachTurns.id, id), isNull(schema.coachTurns.outcome)))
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
    .where(
      and(eq(schema.coachTurns.conversationId, conversationId), shownInCoach)
    )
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
    .where(shownInCoach)
    .all()

/** The Athlete's newest message to the Coach, which says whether this month's limit was reached. */
export const readNewestTurn = (db: PhoneDatabase): TurnRow | undefined =>
  db
    .select()
    .from(schema.coachTurns)
    // A turn TrainWise asked for stops at 80% of the limit, so it never says the Athlete's own messages have.
    .where(
      and(
        isNull(schema.coachTurns.insightId),
        isNull(schema.coachTurns.activityId)
      )
    )
    .orderBy(desc(schema.coachTurns.askedAt))
    .limit(1)
    .get()

/** Keeps how the Athlete answered a Pain Report the Coach drafted in the turn `turnId`, on this phone only. */
export const answerPainDraft = (
  db: PhoneDatabase,
  turnId: string,
  painId: string,
  answer: schema.PainDraftAnswer
): void => {
  const turn = db
    .select({ painAnswers: schema.coachTurns.painAnswers })
    .from(schema.coachTurns)
    .where(eq(schema.coachTurns.id, turnId))
    .get()
  if (turn === undefined) return
  db.update(schema.coachTurns)
    .set({ painAnswers: { ...turn.painAnswers, [painId]: answer } })
    .where(eq(schema.coachTurns.id, turnId))
    .run()
}

/** Keeps how the Athlete answered time off the Coach drafted, on this phone. */
export const answerTimeOffDraft = (
  db: PhoneDatabase,
  turnId: string,
  timeOffId: string,
  answer: schema.TimeOffDraftAnswer
): void => {
  const turn = db
    .select({ timeOffAnswers: schema.coachTurns.timeOffAnswers })
    .from(schema.coachTurns)
    .where(eq(schema.coachTurns.id, turnId))
    .get()
  if (turn === undefined) return
  db.update(schema.coachTurns)
    .set({ timeOffAnswers: { ...turn.timeOffAnswers, [timeOffId]: answer } })
    .where(eq(schema.coachTurns.id, turnId))
    .run()
}
