import { z } from 'zod'

/** The most Conversations one Update says anything about: pinned, archived or deleted ones. */
export const MOST_CONVERSATIONS = 10_000

/**
 * The payload of each Command that pins, unpins, archives, unarchives or
 * deletes one of the Athlete's Conversations on every phone, by the ID the
 * phone made with its first message. One TrainWise has no message of yet,
 * such as one still waiting for signal, is kept all the same.
 */
export const ConversationCommand = z.object({ id: z.uuid() })

export type ConversationCommand = z.infer<typeof ConversationCommand>

/**
 * What the Athlete did to one Conversation, as an Update carries it, each as
 * when they did it. Archived holds while no message is newer than
 * `archivedAt`, so asking again brings it back; deleted means every message
 * up to `deletedAt` is erased, so a phone drops the ones it still has.
 */
export const ConversationState = z.object({
  id: z.uuid(),
  pinnedAt: z.iso.datetime().nullable(),
  archivedAt: z.iso.datetime().nullable(),
  deletedAt: z.iso.datetime().nullable(),
})

export type ConversationState = z.infer<typeof ConversationState>
