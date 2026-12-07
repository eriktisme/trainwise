import {
  type Command,
  COMMAND_BATCH_LIMIT,
  type CommandAnswer,
  type CommandAnswers,
  type CommandName,
  type CommandPayload,
} from '@repo/contracts'
import { and, asc, eq, inArray } from 'drizzle-orm'

import type { ApiResult } from '@/api/client'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

type Failure = Extract<ApiResult<unknown>, { ok: false }>

export type SendOutcome = { readonly ok: true } | Failure

/** A transaction on the phone's database, or the database itself. */
type Writer = Pick<PhoneDatabase, 'insert'>

/**
 * Adds a Command to the outbox. Call it in the transaction that writes the
 * change to the phone's own tables, so a screen shows the change at once and
 * the change is never kept without the Command that sends it.
 */
export const addCommand = <N extends CommandName>(
  tx: Writer,
  command: {
    readonly id: string
    readonly name: N
    readonly payload: CommandPayload<N>
    readonly createdAt: Date
  }
): void => {
  tx.insert(schema.outbox).values(command).run()
}

const waiting = (db: PhoneDatabase): Command[] =>
  db
    .select()
    .from(schema.outbox)
    .where(eq(schema.outbox.status, 'waiting'))
    .orderBy(asc(schema.outbox.position))
    .limit(COMMAND_BATCH_LIMIT)
    .all()
    .map((row) => ({
      id: row.id,
      name: row.name,
      payload: row.payload,
      createdAt: row.createdAt.toISOString(),
    }))

// One transaction, so a crash keeps either every answer of a batch or none, and none is lost to a resend.
const storeAnswers = (
  db: PhoneDatabase,
  answers: readonly CommandAnswer[]
): void => {
  db.transaction((tx) => {
    const accepted = answers.flatMap((answer) =>
      answer.status === 'accepted' ? [answer.id] : []
    )
    if (accepted.length > 0)
      tx.delete(schema.outbox).where(inArray(schema.outbox.id, accepted)).run()
    for (const answer of answers)
      if (answer.status === 'refused')
        tx.update(schema.outbox)
          .set({
            status: 'refused',
            reason: answer.reason,
            message: answer.message,
          })
          .where(eq(schema.outbox.id, answer.id))
          .run()
  })
}

/**
 * Sends every waiting Command, oldest first, a batch at a time, and keeps
 * each answer. It stops when TrainWise answers fewer Commands than it sent,
 * which means one failed, so the rest wait and go again in the same order.
 */
export const sendWaiting = async ({
  db,
  post,
}: {
  readonly db: PhoneDatabase
  readonly post: (
    commands: readonly Command[]
  ) => Promise<ApiResult<CommandAnswers>>
}): Promise<SendOutcome> => {
  for (;;) {
    const batch = waiting(db)
    if (batch.length === 0) return { ok: true }
    const result = await post(batch)
    if (!result.ok) return result
    const sent = new Set(batch.map(({ id }) => id))
    const answers = result.data.answers.filter(({ id }) => sent.has(id))
    storeAnswers(db, answers)
    if (answers.length < batch.length) return { ok: false, reason: 'failed' }
  }
}

/** Forgets a refused Command once the Athlete has seen why. */
export const dismissRefused = (db: PhoneDatabase, id: string): void => {
  db.delete(schema.outbox)
    .where(and(eq(schema.outbox.id, id), eq(schema.outbox.status, 'refused')))
    .run()
}
