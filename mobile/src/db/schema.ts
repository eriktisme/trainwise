import type { Sport } from '@repo/contracts'
import { sql } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  real,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core'

/** The Activities the API has sent, as `@repo/contracts` shapes them. */
export const activities = sqliteTable(
  'activities',
  {
    id: text('id').primaryKey(),
    sport: text('sport').$type<Sport>().notNull(),
    name: text('name').notNull(),
    startedAt: integer('started_at', { mode: 'timestamp_ms' }).notNull(),
    durationSeconds: integer('duration_seconds').notNull(),
    distanceMeters: real('distance_meters'),
  },
  // Screens list Activities newest first.
  (table) => [index('activities_started_at').on(table.startedAt)]
)

/** How far the phone's last Update got, in a single row. */
export const updateState = sqliteTable(
  'update_state',
  {
    id: integer('id').primaryKey(),
    /** The cursor of the last page the phone stored, or null before the first. */
    cursor: text('cursor'),
    /** When the phone last caught up with every change, or null if it never has. */
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }),
    /** Why the last Update failed, or null when it worked. */
    failure: text('failure', {
      enum: ['not configured', 'offline', 'signed out', 'failed'],
    }),
  },
  (table) => [check('update_state_one_row', sql`${table.id} = 1`)]
)
