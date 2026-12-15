import type { ConversationState } from '@repo/contracts'
import { and, eq, lte, max } from 'drizzle-orm'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import type { Apply } from '@/outbox/replay'
import type { PhoneDatabase } from '@/update/update'

export type ConversationRow = typeof schema.conversations.$inferSelect

type Change = Partial<Omit<ConversationRow, 'id'>>

const change = (tx: PhoneDatabase, id: string, set: Change) => {
  tx.insert(schema.conversations)
    .values({ id, ...set })
    .onConflictDoUpdate({ target: schema.conversations.id, set })
    .run()
}

// The newest message's time, so archiving and deleting say the same thing however often a rebuild applies them.
const newestAskedAt = (tx: PhoneDatabase, id: string): Date =>
  tx
    .select({ newest: max(schema.coachTurns.askedAt) })
    .from(schema.coachTurns)
    .where(eq(schema.coachTurns.conversationId, id))
    .get()?.newest ?? new Date(0)

const eraseMessages = (tx: PhoneDatabase, id: string, upTo: Date) => {
  tx.delete(schema.coachTurns)
    .where(
      and(
        eq(schema.coachTurns.conversationId, id),
        lte(schema.coachTurns.askedAt, upTo)
      )
    )
    .run()
}

// As TrainWise does: a pinned one leaves the archive, and an archived one is unpinned.
export const applyPin: Apply<'pinConversation'> = (tx, { id }) =>
  change(tx, id, { pinnedAt: new Date(), archivedAt: null })

export const applyUnpin: Apply<'unpinConversation'> = (tx, { id }) =>
  change(tx, id, { pinnedAt: null })

export const applyArchive: Apply<'archiveConversation'> = (tx, { id }) =>
  change(tx, id, { archivedAt: newestAskedAt(tx, id), pinnedAt: null })

export const applyUnarchive: Apply<'unarchiveConversation'> = (tx, { id }) =>
  change(tx, id, { archivedAt: null })

/** Erases the messages on this phone at once, which no rebuild brings back, since TrainWise erases them too. */
export const applyDelete: Apply<'deleteConversation'> = (tx, { id }) => {
  const deletedAt = newestAskedAt(tx, id)
  eraseMessages(tx, id, deletedAt)
  change(tx, id, { deletedAt, pinnedAt: null, archivedAt: null })
}

/**
 * Replaces both copies with the last Update page's list, which carries every
 * Conversation the Athlete pinned, archived or deleted, and erases what this
 * phone still has of a deleted one, such as a message another phone deleted.
 */
export const replaceConversations = (
  tx: PhoneDatabase,
  given: readonly ConversationState[]
): void => {
  const rows = given.map(({ id, pinnedAt, archivedAt, deletedAt }) => ({
    id,
    pinnedAt: pinnedAt === null ? null : new Date(pinnedAt),
    archivedAt: archivedAt === null ? null : new Date(archivedAt),
    deletedAt: deletedAt === null ? null : new Date(deletedAt),
  }))
  for (const table of [schema.confirmedConversations, schema.conversations]) {
    clearTable(tx, table)
    for (const row of rows) tx.insert(table).values(row).run()
  }
  for (const { id, deletedAt } of rows)
    if (deletedAt !== null) eraseMessages(tx, id, deletedAt)
}

/** What the Athlete did to each Conversation, for the list. */
export const readConversationStates = (db: PhoneDatabase): ConversationRow[] =>
  db.select().from(schema.conversations).all()
