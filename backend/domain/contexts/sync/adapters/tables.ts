import { sql } from 'drizzle-orm'
import {
  check,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

// Grants, policies and FORCE are in the sync_access migration, which drizzle-kit cannot write.
export const syncSchema = pgSchema('sync')

/** When each part of what an Athlete has was last changed by a Command, and on which phone, so a late change from another never overwrites it. */
export const latestChanges = syncSchema
  .table(
    'latest_changes',
    {
      // No foreign key: the Athlete belongs to another context's schema.
      athleteId: uuid('athlete_id').notNull(),
      /** Named by `ORDER` in `domain/order.ts`; an ID or a day, never what was changed. */
      part: text('part').notNull(),
      madeAt: timestamp('made_at', { withTimezone: true }).notNull(),
      /** The sign-in it was sent with, which each phone has its own of. */
      phone: text('phone').notNull(),
    },
    (table) => [primaryKey({ columns: [table.athleteId, table.part] })]
  )
  .enableRLS()

/** The ledger: every Command handled for an Athlete, with the answer it got. */
export const handledCommands = syncSchema
  .table(
    'handled_commands',
    {
      // No foreign key: the Athlete belongs to another context's schema.
      athleteId: uuid('athlete_id').notNull(),
      commandId: uuid('command_id').notNull(),
      name: text('name').notNull(),
      // Null only inside the transaction that claimed the Command, which sets it before it commits.
      outcome: text('outcome', { enum: ['accepted', 'refused'] }),
      reason: text('reason'),
      message: text('message'),
      handledAt: timestamp('handled_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    // Per Athlete, so one Athlete's Command ID never answers for another's.
    (table) => [
      primaryKey({ columns: [table.athleteId, table.commandId] }),
      check(
        'handled_commands_answer',
        sql`${table.outcome} is null or ${table.outcome} = 'accepted' or (${table.outcome} = 'refused' and ${table.reason} is not null and ${table.message} is not null)`
      ),
    ]
  )
  .enableRLS()
