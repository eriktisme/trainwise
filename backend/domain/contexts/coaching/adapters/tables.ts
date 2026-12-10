import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta'
import type { CoachOutcome } from '@repo/contracts'
import {
  bigint,
  index,
  integer,
  jsonb,
  pgSchema,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

import type { ToolCall } from '../app/ports'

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
      // When a request last began answering it, so one that died can be taken over.
      startedAt: timestamp('started_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
      question: text('question').notNull(),
      answer: text('answer').notNull().default(''),
      // Null while it is being answered.
      outcome: turnOutcome('outcome'),
      // What the turn adds to the Conversation, sent back with every later turn.
      messages: jsonb('messages')
        .$type<BetaMessageParam[]>()
        .notNull()
        .default([]),
      toolCalls: jsonb('tool_calls').$type<ToolCall[]>().notNull().default([]),
      // What its calls to the model cost, in millionths of a dollar.
      costMicros: integer('cost_micros').notNull().default(0),
      // Its place among the Athlete's settled turns, numbered as it settles, so an Update sends each once and in order.
      settledSeq: bigint('settled_seq', { mode: 'number' }),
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
