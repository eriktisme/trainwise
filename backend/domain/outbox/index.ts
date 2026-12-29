import {
  and,
  eq,
  exists,
  gt,
  inArray,
  isNull,
  lt,
  max,
  notExists,
  sql,
} from 'drizzle-orm'
import { v5 as uuidv5, v7 as uuidv7 } from 'uuid'

import type {
  AnyConnection,
  AthleteScope,
  Transaction,
} from '@/domain/db/connection'

import { type Eraser, tableName } from '@/domain/db/eraser'
import { testClockPayload } from '@/domain/platform/test-clock'

import { handledMessages, messages } from './tables'

/** Every kind of message a producer may record. */
export const MESSAGE_TYPES = [
  'noop',
  'intervals connected',
  'sync thresholds',
  'season plan inputs changed',
  'sync activity',
  'catch up activities',
  'check intervals access',
  'deliver workouts',
  'match activities',
  'sync hevy workouts',
  'sync hevy exercises',
  'measure activities',
  'sync wellness',
  'workout missed',
  'workout no longer missed',
  'answer missed workouts',
  'update forecasts',
  'erase account',
  'prepare proposal',
  'write workout review',
  'week closed',
  'read entitlement',
] as const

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

// Fixed, so the same name always gives the same message ID.
const MESSAGE_NAMESPACE = '6f1c2b8e-3d4a-5b6c-9d7e-8f9a0b1c2d3e'

/** A message ID made from a name, such as `sync-thresholds:{athleteId}:{day}`, so recording it twice adds one message. */
export const messageIdFor = (name: string): string =>
  uuidv5(name, MESSAGE_NAMESPACE)

// In the transaction of the change it announces; the relay is asked for only once that commits. Answers whether it was new.
export const recordMessage = async (
  { tx, athleteId, relayAfterCommit }: AthleteScope,
  message: {
    readonly type: MessageType
    readonly payload: Payload
    /** From messageIdFor, for a message that must be recorded at most once. */
    readonly id?: string
  }
): Promise<boolean> => {
  // Only the columns the API may write; Drizzle's insert would name every column, even as default.
  // No RETURNING: the API may insert a message but not read one back.
  const inserted = await tx.execute(sql`
    insert into ${messages} (id, athlete_id, type, payload)
    values (${message.id ?? uuidv7()}, ${athleteId}, ${message.type}, ${JSON.stringify({ ...message.payload, ...testClockPayload() })}::jsonb)
    on conflict do nothing
  `)
  if (!Array.isArray(inserted) && inserted.rowCount === 0) return false
  relayAfterCommit()
  return true
}

const RELAY_BATCH = 100

/**
 * Whether a later message of the same type for the same Athlete waits or was
 * handled, so a burst of changes is handled once, by its last message. A
 * dead one does not count, since it will never be handled. IDs from
 * recordMessage are UUIDv7s, which order by when they were made. Null once
 * the message is forgotten, so it is only marked handled.
 */
export const whenRecorded = (
  connection: AnyConnection,
  message: QueuedMessage
): Promise<{ readonly hasLater: boolean } | null> =>
  connection.asRelay(async (tx) => {
    const [own] = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(eq(messages.id, message.id))
    if (own === undefined) return null
    const [later] = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.athleteId, message.athleteId),
          eq(messages.type, message.type),
          gt(messages.id, message.id),
          isNull(messages.deadAt)
        )
      )
      .limit(1)
    return { hasLater: later !== undefined }
  })

/** When the newest message of a type kept was recorded, for any Athlete, by the database's clock; null when none is kept. */
export const lastRecordedOf = (
  connection: AnyConnection,
  type: MessageType
): Promise<Date | null> =>
  connection.asRelay(async (tx) => {
    const [newest] = await tx
      .select({ at: max(messages.createdAt) })
      .from(messages)
      .where(eq(messages.type, type))
    return newest?.at ?? null
  })

/**
 * Whether a message of the same type, about the same thing by `key` in its
 * payload when given, was recorded after this one and still waits, neither
 * handled nor dead, so handling that one covers this one too; one handled
 * already may have read before this one's change committed, since a message
 * is dated when its transaction starts. With `handledToo`, for a message
 * about a change made elsewhere before it was recorded, one handled already
 * covers it as well. Ordered by when each was recorded, since an ID made
 * from a name says nothing of time.
 */
export const hasLaterAbout = (
  connection: AnyConnection,
  message: QueuedMessage,
  { key, handledToo = false }: { key?: string; handledToo?: boolean } = {}
): Promise<boolean> =>
  connection.asRelay(async (tx) => {
    const later = await tx.execute<{ id: string }>(sql`
      select later.id from ${messages} own
      join ${messages} later
        on later.athlete_id = own.athlete_id
        and later.type = own.type
        and ${key === undefined ? sql`true` : sql`later.payload->>${key} = own.payload->>${key}`}
        and (later.created_at, later.id) > (own.created_at, own.id)
        and later.dead_at is null
        and (${handledToo} or not exists (select 1 from ${handledMessages} h where h.message_id = later.id))
      where own.id = ${message.id}
      limit 1
    `)
    return later.rows.length > 0
  })

/**
 * Records the message handled inside the transaction of the work it asked
 * for, so the two commit together or not at all. It takes the relay's role
 * for the rest of that transaction, which only the jobs Worker's login may.
 * False when it was handled already, and the caller then rolls back.
 */
export const recordHandledIn = async (
  { tx }: AthleteScope,
  messageId: string
): Promise<boolean> => {
  await tx.execute(sql`set local role trainwise_relay`)
  const [claimed] = await tx
    .insert(handledMessages)
    .values({ messageId })
    .onConflictDoNothing({ target: handledMessages.messageId })
    .returning({ id: handledMessages.messageId })
  return claimed !== undefined
}

// A crash between sending and committing sends a batch again, which handleOnce makes harmless.
export const relayWaiting = async (
  connection: AnyConnection,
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

// One transaction, so a handler that fails leaves no record and is retried.
export const handleOnce = (
  connection: AnyConnection,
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

export const markDead = (
  connection: AnyConnection,
  id: string
): Promise<void> =>
  connection.asRelay(async (tx) => {
    await tx
      .update(messages)
      .set({ deadAt: sql`now()` })
      .where(eq(messages.id, id))
  })

/** Whether a message was handled, is dead after its last try, or still waits or runs. */
export const fateOf = (
  connection: AnyConnection,
  id: string
): Promise<'waiting' | 'handled' | 'dead'> =>
  connection.asRelay(async (tx) => {
    const [message] = await tx
      .select({ deadAt: messages.deadAt, handledAt: handledMessages.handledAt })
      .from(messages)
      .leftJoin(handledMessages, eq(handledMessages.messageId, messages.id))
      .where(eq(messages.id, id))
    if (message === undefined) return 'waiting'
    if (message.handledAt !== null) return 'handled'
    return message.deadAt === null ? 'waiting' : 'dead'
  })

const isHandled = (tx: Transaction) =>
  tx
    .select({ id: handledMessages.messageId })
    .from(handledMessages)
    .where(eq(handledMessages.messageId, messages.id))

// Duplicates stop once the queue's 4-day retention ends; a message never handled stays until resendLost finds it.
export const forgetHandled = (
  connection: AnyConnection,
  before: Date
): Promise<{ readonly messages: number; readonly handled: number }> =>
  connection.asRelay(async (tx) => {
    const forgotten = await tx
      .delete(messages)
      .where(
        and(
          lt(messages.relayedAt, before),
          isNull(messages.deadAt),
          exists(isHandled(tx))
        )
      )
      .returning({ id: messages.id })
    const handled = await tx
      .delete(handledMessages)
      .where(lt(handledMessages.handledAt, before))
      .returning({ id: handledMessages.messageId })
    return { messages: forgotten.length, handled: handled.length }
  })

// Relayed long ago yet neither handled nor dead: the queue lost it, so it is sent again.
export const resendLost = (
  connection: AnyConnection,
  relayedBefore: Date
): Promise<readonly string[]> =>
  connection.asRelay(async (tx) => {
    const lost = await tx
      .update(messages)
      .set({ relayedAt: null })
      .where(
        and(
          lt(messages.relayedAt, relayedBefore),
          isNull(messages.deadAt),
          notExists(isHandled(tx))
        )
      )
      .returning({ type: messages.type })
    return lost.map((message) => message.type)
  })

/**
 * Deletes an erased Athlete's messages and their handled records, which
 * carry only the message's ID, so they are found through the messages first.
 */
export const outboxEraser: Eraser = {
  tables: [tableName(handledMessages), tableName(messages)],
  erase: async ({ tx, athleteId }) => {
    await tx
      .delete(handledMessages)
      .where(
        inArray(
          handledMessages.messageId,
          tx
            .select({ id: messages.id })
            .from(messages)
            .where(eq(messages.athleteId, athleteId))
        )
      )
    await tx.delete(messages).where(eq(messages.athleteId, athleteId))
  },
}
