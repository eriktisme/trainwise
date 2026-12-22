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
