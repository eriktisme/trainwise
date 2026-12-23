import {
  type Command,
  COMMAND_BATCH_LIMIT,
  type CommandAnswer,
  type CommandAnswers,
  type CommandName,
  type CommandPayload,
  QuestionRefusal,
} from '@repo/contracts'
import {
  and,
  asc,
  count,
  eq,
  gte,
  inArray,
  isNull,
  ne,
  notInArray,
  or,
  sql,
} from 'drizzle-orm'

import type { ApiResult } from '@/api/client'
import { reportError } from '@/crash-reports/report'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

import { COMMAND_ACCEPTS, COMMAND_APPLIES, COMMAND_DISCARDS } from './commands'
import { type AnyApplies, applyAlone, rebuild } from './replay'

type Failure = Extract<ApiResult<unknown>, { ok: false }>

export type SendOutcome = { readonly ok: true } | Failure

/** A transaction on the phone's database, or the database itself. */
type Writer = Pick<PhoneDatabase, 'insert'>

/** Adds a Command to the outbox, without applying it; `saveCommand` does both. */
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

/**
 * Saves a change: applies the Command to the phone's own tables and adds it
 * to the outbox, in one transaction, so a screen shows the change at once and
 * the change is never kept without the Command that sends it.
 */
export const saveCommand = <N extends CommandName>(
  db: PhoneDatabase,
  command: {
    readonly id: string
    readonly name: N
    readonly payload: CommandPayload<N>
    readonly createdAt: Date
  },
  applies: AnyApplies = COMMAND_APPLIES
): void => {
  db.transaction((tx) => {
    applies[command.name]?.(tx, command.payload as never)
    addCommand(tx, command)
  })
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
  answers: readonly CommandAnswer[],
  applies: AnyApplies,
  accepts: AnyApplies
): void => {
  db.transaction((tx) => {
    const accepted = answers.flatMap((answer) =>
      answer.status === 'accepted' ? [answer.id] : []
    )
    // Kept, and still applied, until an Update brings what TrainWise made of it.
    if (accepted.length > 0) {
      tx.update(schema.outbox)
        .set({ status: 'accepted' })
        .where(inArray(schema.outbox.id, accepted))
        .run()
      for (const row of tx
        .select({ name: schema.outbox.name, payload: schema.outbox.payload })
        .from(schema.outbox)
        .where(inArray(schema.outbox.id, accepted))
        .orderBy(asc(schema.outbox.position))
        .all())
        applyAlone(tx, () => accepts[row.name]?.(tx, row.payload as never))
    }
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
    if (answers.some(({ status }) => status === 'refused')) rebuild(tx, applies)
  })
}

/** How many failed sends make the first waiting Command count as stuck, so the Athlete sees it. */
export const STUCK_AFTER = 5

// Counts against the first waiting Command, which is the one holding the rest back.
const countFailure = (db: PhoneDatabase, failure: Failure): void => {
  if (failure.reason !== 'failed' && failure.reason !== 'rejected') return
  const head = waiting(db)[0]
  if (head === undefined) return
  db.update(schema.outbox)
    .set({
      failures:
        failure.reason === 'rejected'
          ? STUCK_AFTER
          : sql`${schema.outbox.failures} + 1`,
    })
    .where(eq(schema.outbox.id, head.id))
    .run()
}

/**
 * Sends every waiting Command, oldest first, a batch at a time, and keeps
 * each answer. It stops when TrainWise answers fewer Commands than it sent,
 * which means one failed, so the rest wait and go again in the same order.
 * A failure counts against the first waiting Command; a rejected request
 * makes it stuck at once, since sending it again cannot help.
 */
export const sendWaiting = async ({
  db,
  post,
  applies = COMMAND_APPLIES,
  accepts = COMMAND_ACCEPTS,
}: {
  readonly db: PhoneDatabase
  readonly applies?: AnyApplies
  readonly accepts?: AnyApplies
  /** Sends a batch, with this phone's clock as it goes, so TrainWise can put right one that is off. */
  readonly post: (
    commands: readonly Command[],
    sentAt: Date
  ) => Promise<ApiResult<CommandAnswers>>
}): Promise<SendOutcome> => {
  for (;;) {
    const batch = waiting(db)
    if (batch.length === 0) return { ok: true }
    const result = await post(batch, new Date())
    if (!result.ok) {
      countFailure(db, result)
      return result
    }
    const sent = new Set(batch.map(({ id }) => id))
    const answers = result.data.answers.filter(({ id }) => sent.has(id))
    try {
      storeAnswers(db, answers, applies, accepts)
    } catch (error) {
      reportError(error)
      // Not counted, since TrainWise has them: sent again, they get the same answers.
      return { ok: false, reason: 'failed' }
    }
    if (answers.length < batch.length) {
      const failed = { ok: false, reason: 'failed' } as const
      countFailure(db, failed)
      return failed
    }
  }
}

/**
 * Takes a Command not yet sent out of the outbox, and its change off the
 * screens, so taking it back never reaches TrainWise. False once it was
 * sent, when only another Command can take it back.
 */
export const withdrawWaiting = (
  db: PhoneDatabase,
  id: string,
  applies: AnyApplies = COMMAND_APPLIES
): boolean =>
  db.transaction((tx) => {
    const unsent = and(
      eq(schema.outbox.id, id),
      eq(schema.outbox.status, 'waiting')
    )
    if (
      tx
        .select({ id: schema.outbox.id })
        .from(schema.outbox)
        .where(unsent)
        .get() === undefined
    )
      return false
    tx.delete(schema.outbox).where(unsent).run()
    rebuild(tx, applies)
    return true
  })

/** Forgets a refused Command once the Athlete has seen why. */
export const dismissRefused = (db: PhoneDatabase, id: string): void => {
  db.delete(schema.outbox)
    .where(and(eq(schema.outbox.id, id), eq(schema.outbox.status, 'refused')))
    .run()
}

/** Gives up on a stuck Command, and takes its change off the screens, so the changes behind it can go. */
export const discardStuck = (
  db: PhoneDatabase,
  id: string,
  applies: AnyApplies = COMMAND_APPLIES,
  discards: AnyApplies = COMMAND_DISCARDS
): void => {
  db.transaction((tx) => {
    const stuck = and(
      eq(schema.outbox.id, id),
      eq(schema.outbox.status, 'waiting'),
      gte(schema.outbox.failures, STUCK_AFTER)
    )
    const row = tx
      .select({ name: schema.outbox.name, payload: schema.outbox.payload })
      .from(schema.outbox)
      .where(stuck)
      .get()
    if (row !== undefined) discards[row.name]?.(tx, row.payload as never)
    tx.delete(schema.outbox).where(stuck).run()
    rebuild(tx, applies)
  })
}

/** Why TrainWise refuses an answer to a question that had closed, which the Activity says calmly, rather than Home as an error. */
export const QUESTION_CLOSED = QuestionRefusal.enum['question not waiting']

// Saved by older builds on their own, not by the Athlete, so the count of their changes leaves them out.
const NOT_COUNTED: readonly string[] = [
  'setTrackingChoice' satisfies CommandName,
]

export const OUTBOX_TABLES = [schema.outbox]

/** Every Command in the outbox, whatever became of it. */
export const readCommands = (db: PhoneDatabase) =>
  db.select().from(schema.outbox).all()

/**
 * What `ChangesNotice` shows: how many Commands wait to send, the first one if
 * it is stuck, and each refused one until the Athlete dismisses it.
 */
export const readOutbox = (db: PhoneDatabase) => {
  const head = db
    .select({
      id: schema.outbox.id,
      name: schema.outbox.name,
      failures: schema.outbox.failures,
    })
    .from(schema.outbox)
    .where(eq(schema.outbox.status, 'waiting'))
    .orderBy(asc(schema.outbox.position))
    .get()
  const stuck = head !== undefined && head.failures >= STUCK_AFTER
  const unsent =
    db
      .select({ count: count() })
      .from(schema.outbox)
      .where(
        and(
          eq(schema.outbox.status, 'waiting'),
          notInArray(schema.outbox.name, [...NOT_COUNTED])
        )
      )
      .get()?.count ?? 0
  // A stuck Command has its own card; one not counted was never in `unsent`.
  const counted = stuck && !NOT_COUNTED.includes(head.name)
  return {
    waiting: counted ? unsent - 1 : unsent,
    stuck: stuck ? head.id : null,
    refused: db
      .select({ id: schema.outbox.id, message: schema.outbox.message })
      .from(schema.outbox)
      .where(
        and(
          eq(schema.outbox.status, 'refused'),
          or(
            ne(schema.outbox.name, 'answerActivityQuestion'),
            isNull(schema.outbox.reason),
            ne(schema.outbox.reason, QUESTION_CLOSED)
          )
        )
      )
      .orderBy(asc(schema.outbox.position))
      .all(),
  }
}
