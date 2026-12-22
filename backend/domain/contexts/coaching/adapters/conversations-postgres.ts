import { and, eq, isNull, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import { conversations, turns } from './tables'

/** What one Command sets on a Conversation, each time as when the Athlete did it. */
export type ConversationChange = Partial<
  Pick<
    typeof conversations.$inferInsert,
    'pinnedAt' | 'archivedAt' | 'deletedAt'
  >
>

/** Sets what one Command changes on one of the Athlete's Conversations, adding its row the first time. */
export const changeConversation = async (
  { tx, athleteId }: AthleteScope,
  id: string,
  change: ConversationChange
): Promise<void> => {
  await tx
    .insert(conversations)
    .values({ id, athleteId, ...change })
    .onConflictDoUpdate({
      target: [conversations.athleteId, conversations.id],
      set: change,
    })
}

/**
 * Erases the words of every message of the Athlete's in one Conversation,
 * what the Coach answered and the tools it called, and answers when the
 * newest was asked, or undefined when there were none. Each turn stays, with
 * only what it cost, since the Spend Cap counts it whatever was deleted; one
 * still being answered settles as failed, so its answer is never kept. A
 * Proposal it drafted, or a Pain Report the Athlete confirmed, stays, since it
 * belongs to the plan.
 */
export const eraseMessages = async (
  { tx, athleteId }: AthleteScope,
  conversationId: string,
  at: Date
): Promise<Date | undefined> => {
  const erased = await tx
    .update(turns)
    .set({
      question: '',
      answer: '',
      messages: [],
      toolCalls: [],
      outcome: sql`coalesce(${turns.outcome}, 'failed')`,
      erasedAt: at,
    })
    .where(
      and(
        eq(turns.athleteId, athleteId),
        eq(turns.conversationId, conversationId),
        isNull(turns.erasedAt)
      )
    )
    .returning({ askedAt: turns.askedAt })
  return erased.reduce<Date | undefined>(
    (newest, { askedAt }) =>
      newest === undefined || askedAt > newest ? askedAt : newest,
    undefined
  )
}

/** Every Conversation the Athlete pinned, archived or deleted. */
export const conversationsOf = async ({ tx, athleteId }: AthleteScope) =>
  tx
    .select({
      id: conversations.id,
      pinnedAt: conversations.pinnedAt,
      archivedAt: conversations.archivedAt,
      deletedAt: conversations.deletedAt,
    })
    .from(conversations)
    .where(eq(conversations.athleteId, athleteId))
