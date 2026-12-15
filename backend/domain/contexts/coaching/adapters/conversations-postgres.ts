import { and, eq } from 'drizzle-orm'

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
 * Erases every message of the Athlete's in one Conversation, with what the
 * Coach answered and the tools it called, and answers when the newest was
 * asked, or undefined when there were none.
 */
export const eraseMessages = async (
  { tx, athleteId }: AthleteScope,
  conversationId: string
): Promise<Date | undefined> => {
  const erased = await tx
    .delete(turns)
    .where(
      and(
        eq(turns.athleteId, athleteId),
        eq(turns.conversationId, conversationId)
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
