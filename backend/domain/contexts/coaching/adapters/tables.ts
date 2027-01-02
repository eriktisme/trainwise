import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta'
import type { CoachOutcome } from '@repo/contracts'
import { sql } from 'drizzle-orm'
import {
  bigint,
  check,
  date,
  index,
  integer,
  json,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

import type { InsightKind, InsightReason } from '@/domain/engine'

import type { ToolCall } from '../app/ports'
import { HIGHEST_SPEND_CAP, SPEND_CAP } from '../domain/spend'
import type { Suggestion } from '../domain/insight'

// Grants, policies and FORCE are in the coaching_access migration, which drizzle-kit cannot write.
export const coachingSchema = pgSchema('coaching')

const OUTCOMES = [
  'answered',
  'over cap',
  'declined',
  'failed',
] as const satisfies readonly CoachOutcome[]

export const turnOutcome = coachingSchema.enum('outcome', OUTCOMES)

/** One message from the Athlete in a Conversation with the Coach, and its answer. */
export const turns = coachingSchema
  .table(
    'turns',
    {
      // The message's ID, made on the phone.
      id: uuid('id').primaryKey(),
      athleteId: uuid('athlete_id').notNull(),
      conversationId: uuid('conversation_id').notNull(),
      askedAt: timestamp('asked_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
      // When a request last began answering it, so one that died can be taken over, and only that request settles it.
      startedAt: timestamp('started_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
      question: text('question').notNull(),
      answer: text('answer').notNull().default(''),
      // Null while it is being answered.
      outcome: turnOutcome('outcome'),
      // What the turn adds to the Conversation, sent back with every later turn; json, not jsonb, which would reorder a tool input's keys and miss the prompt cache.
      messages: json('messages')
        .$type<BetaMessageParam[]>()
        .notNull()
        .default([]),
      toolCalls: jsonb('tool_calls').$type<ToolCall[]>().notNull().default([]),
      // What its calls to the model cost, in millionths of a dollar.
      costMicros: integer('cost_micros').notNull().default(0),
      // The most its running call may cost, counted until the call ends, so a call the runtime cancels is never counted short.
      heldMicros: integer('held_micros').notNull().default(0),
      // Its place among the Athlete's settled turns, numbered as it settles, so an Update sends each once and in order.
      settledSeq: bigint('settled_seq', { mode: 'number' }),
      // When the Athlete stopped it: the request answering it settles it unanswered before its next call.
      stoppedAt: timestamp('stopped_at', { withTimezone: true }),
      // When the Athlete deleted its Conversation: its words are gone, and only what it cost stays, which the Spend Cap still counts.
      erasedAt: timestamp('erased_at', { withTimezone: true }),
      // The Insight TrainWise asked the Coach to prepare a Proposal for, unasked; null for the Athlete's own message.
      insightId: uuid('insight_id'),
      // The Activity TrainWise asked the Coach to write a Workout Review of, unasked; null otherwise.
      activityId: uuid('activity_id'),
    },
    (table) => [
      index('turns_athlete_conversation').on(
        table.athleteId,
        table.conversationId,
        table.askedAt
      ),
      index('turns_athlete_asked_at').on(table.athleteId, table.askedAt),
      index('turns_athlete_settled').on(table.athleteId, table.settledSeq),
    ]
  )
  .enableRLS()

/** What TrainWise noticed that the Athlete should know, kept from the day it was raised until it passed. */
export const insights = coachingSchema
  .table(
    'insights',
    {
      // From the Athlete, its kind, its subject and the day it was raised.
      id: uuid('id').primaryKey(),
      athleteId: uuid('athlete_id').notNull(),
      kind: text('kind').$type<InsightKind>().notNull(),
      subject: text('subject').notNull(),
      reason: jsonb('reason').$type<InsightReason>().notNull(),
      // A Scenario joins as a kind of its own, so a stored link keeps its shape.
      suggestsKind: text('suggests_kind').$type<Suggestion['kind']>(),
      suggestsId: uuid('suggests_id'),
      raisedOn: date('raised_on', { mode: 'string' }).notNull(),
      passedOn: date('passed_on', { mode: 'string' }),
      // Kept through a reopen, since it reopens under the same ID, so a dismissed one stays dismissed.
      dismissedAt: timestamp('dismissed_at', { withTimezone: true }),
    },
    (table) => [
      // One open Insight for each thing noticed, however many Updates raise it at once.
      uniqueIndex('insights_open')
        .on(table.athleteId, table.kind, table.subject)
        .where(sql`${table.passedOn} is null`),
      index('insights_athlete_passed').on(table.athleteId, table.passedOn),
      check(
        'insights_suggests_whole',
        sql`(${table.suggestsKind} is null) = (${table.suggestsId} is null)`
      ),
    ]
  )
  .enableRLS()

/**
 * What the Athlete did to one of their Conversations, by the ID the phone
 * made with its first message; a Conversation with none of these has no row.
 * Each time is when the Athlete did it on the phone.
 */
export const conversations = coachingSchema
  .table(
    'conversations',
    {
      id: uuid('id').notNull(),
      athleteId: uuid('athlete_id').notNull(),
      pinnedAt: timestamp('pinned_at', { withTimezone: true }),
      // Holds while no message is newer, so asking again brings it back.
      archivedAt: timestamp('archived_at', { withTimezone: true }),
      // Its messages up to then are erased; kept, so a phone that still has them drops them.
      deletedAt: timestamp('deleted_at', { withTimezone: true }),
    },
    // By Athlete first, so an ID another Athlete's phone made can never clash with theirs.
    (table) => [primaryKey({ columns: [table.athleteId, table.id] })]
  )
  .enableRLS()

/**
 * What the Athlete did with the Workout Review of one Activity, by its ID;
 * a review they neither read nor dismissed has no row. Each time is when
 * the Athlete did it on the phone, and is set once.
 */
export const workoutReviews = coachingSchema
  .table(
    'workout_reviews',
    {
      activityId: uuid('activity_id').notNull(),
      athleteId: uuid('athlete_id').notNull(),
      readAt: timestamp('read_at', { withTimezone: true }),
      dismissedAt: timestamp('dismissed_at', { withTimezone: true }),
    },
    (table) => [primaryKey({ columns: [table.athleteId, table.activityId] })]
  )
  .enableRLS()

/**
 * A Message Batch the Coach sends for one of the Athlete's turns and has not
 * deleted at Anthropic yet, which keeps a batch's inputs and results for 29
 * days; deleting the account deletes each one there first. Recorded before
 * it is sent, so one whose answer was lost can still be found and deleted.
 */
export const batches = coachingSchema
  .table(
    'batches',
    {
      athleteId: uuid('athlete_id').notNull(),
      turnId: uuid('turn_id').notNull(),
      // Which of the turn's calls to the model it holds, and which try at it, each counted from 1, so a step sent again finds it.
      call: integer('call').notNull(),
      attempt: integer('attempt').notNull(),
      // Anthropic's ID for it, such as msgbatch_01…, once Anthropic answered with it.
      id: text('id').unique(),
      sentAt: timestamp('sent_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      primaryKey({ columns: [table.turnId, table.call, table.attempt] }),
      index('batches_athlete').on(table.athleteId),
    ]
  )
  .enableRLS()

/**
 * A send whose answer was lost, by its custom ID, outliving erasing the
 * account, after which its IDs name no one; the hourly sweep deletes the
 * batch it made at Anthropic, if it made one, then forgets it.
 */
export const lostSends = coachingSchema
  .table('lost_sends', {
    customId: text('custom_id').primaryKey(),
    // Only so the Athlete's own transaction may record it, as every table it writes is scoped.
    athleteId: uuid('athlete_id').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull(),
  })
  .enableRLS()

/**
 * Each time the owner raised one Athlete's Spend Cap for one calendar month.
 * The highest of a month is its cap, so a row is only ever added: nothing
 * lowers a cap, and a month without one has the default.
 */
export const spendCapRaises = coachingSchema
  .table(
    'spend_cap_raises',
    {
      athleteId: uuid('athlete_id').notNull(),
      // The first day of the month, in UTC.
      month: date('month', { mode: 'string' }).notNull(),
      capMicros: integer('cap_micros').notNull(),
      raisedAt: timestamp('raised_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      primaryKey({ columns: [table.athleteId, table.month, table.capMicros] }),
      check(
        'spend_cap_raises_cap',
        sql`${table.capMicros} > ${sql.raw(String(SPEND_CAP))} and ${table.capMicros} <= ${sql.raw(String(HIGHEST_SPEND_CAP))}`
      ),
    ]
  )
  .enableRLS()
