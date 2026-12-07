import { and, eq, inArray, isNull, lt, sql } from 'drizzle-orm'
import { v7 as uuidv7 } from 'uuid'

import type {
  AthleteScope,
  Connection,
  Transaction,
} from '@/domain/db/connection'

import { handledMessages, messages } from './tables'

/** Every kind of message a producer may record; #15 and #16 add the real ones. */
export const MESSAGE_TYPES = ['noop'] as const

export type MessageType = (typeof MESSAGE_TYPES)[number]

/** IDs and plain values only: a message waits in Cloudflare's queue for days, so it never carries a person's data. */
export type Payload = Readonly<Record<string, string | number | boolean | null>>

/** A message as the queue carries it; its type is a string, since an older or newer Worker may have sent it. */
export interface QueuedMessage {
  readonly id: string
  readonly type: string
  readonly athleteId: string
  readonly payload: Payload
}

export type Handler = (message: QueuedMessage, tx: Transaction) => Promise<void>

// In the transaction of the change it announces; the relay is asked for only once that commits.
export const recordMessage = async (
  { tx, athleteId, relayAfterCommit }: AthleteScope,
  message: { readonly type: MessageType; readonly payload: Payload }
): Promise<void> => {
  // No returning(): the API may add messages but never read them.
  await tx.insert(messages).values({ id: uuidv7(), athleteId, ...message })
  relayAfterCommit()
}

const RELAY_BATCH = 100

/*
 * Sends every message not yet relayed, oldest first, and marks it relayed in
 * the transaction that locked it. A crash after sending and before the commit
 * sends it again on the next run, which handleOnce makes harmless.
 */
export const relayWaiting = async (
  connection: Connection,
  send: (batch: readonly QueuedMessage[]) => Promise<void>
): Promise<number> => {
  let relayed = 0
  for (;;) {
    const sent = await connection.asRelay(async (tx) => {
      const waiting = await tx
        .select({
          id: messages.id,
          type: messages.type,
          athleteId: messages.athleteId,
          payload: messages.payload,
        })
        .from(messages)
        .where(isNull(messages.relayedAt))
        .orderBy(messages.id)
        .limit(RELAY_BATCH)
        .for('update', { skipLocked: true })
      if (waiting.length === 0) return 0
      await send(
        waiting.map((row) => ({ ...row, payload: row.payload as Payload }))
      )
      await tx
        .update(messages)
        .set({ relayedAt: sql`now()` })
        .where(
          inArray(
            messages.id,
            waiting.map((row) => row.id)
          )
        )
      return waiting.length
    })
    relayed += sent
    if (sent < RELAY_BATCH) return relayed
  }
}

/*
 * Runs the handler and records the message as handled in one transaction, so
 * a message delivered twice is acted on once, and a handler that fails leaves
 * no record and is retried.
 */
export const handleOnce = (
  connection: Connection,
  message: QueuedMessage,
  handle: Handler
): Promise<'handled' | 'duplicate'> =>
  connection.asRelay(async (tx) => {
    const [claimed] = await tx
      .insert(handledMessages)
      .values({ messageId: message.id })
      .onConflictDoNothing({ target: handledMessages.messageId })
      .returning({ id: handledMessages.messageId })
    if (claimed === undefined) {
      await tx
        .update(handledMessages)
        .set({ duplicates: sql`${handledMessages.duplicates} + 1` })
        .where(eq(handledMessages.messageId, message.id))
      return 'duplicate'
    }
    await handle(message, tx)
    return 'handled'
  })

export const markDead = (connection: Connection, id: string): Promise<void> =>
  connection.asRelay(async (tx) => {
    await tx
      .update(messages)
      .set({ deadAt: sql`now()` })
      .where(eq(messages.id, id))
  })

/*
 * A duplicate can only arrive while a message is still in the queue, kept 4
 * days, or before it is marked relayed, so older records only take up space.
 * A dead message stays until someone has looked at it.
 */
export const forgetHandled = (
  connection: Connection,
  before: Date
): Promise<{ readonly messages: number; readonly handled: number }> =>
  connection.asRelay(async (tx) => {
    const forgotten = await tx
      .delete(messages)
      .where(and(lt(messages.relayedAt, before), isNull(messages.deadAt)))
      .returning({ id: messages.id })
    const handled = await tx
      .delete(handledMessages)
      .where(lt(handledMessages.handledAt, before))
      .returning({ id: handledMessages.messageId })
    return { messages: forgotten.length, handled: handled.length }
  })
