import { eq } from 'drizzle-orm'
import {
  getTableConfig,
  type PgColumn,
  type PgTable,
} from 'drizzle-orm/pg-core'

import type { AthleteScope } from './connection'

/**
 * How one context erases an Athlete: every table it keeps their rows in, and
 * the deletes that empty them. Each runs as trainwise_erasure, inside the one
 * transaction that erases the Athlete, so either every context's rows go or none.
 */
export interface Eraser {
  /** Every table holding the Athlete's rows, as `schema.table`, which the coverage spec checks. */
  readonly tables: readonly string[]
  readonly erase: (athlete: AthleteScope) => Promise<void>
}

type AthleteTable = PgTable & { readonly athleteId: PgColumn }

export const tableName = (table: PgTable): string => {
  const { schema, name } = getTableConfig(table)
  return `${schema ?? 'public'}.${name}`
}

/** Deletes the Athlete's rows from each table by its `athlete_id`, in the order given. */
export const eraserOf = (...tables: AthleteTable[]): Eraser => ({
  tables: tables.map(tableName),
  erase: async ({ tx, athleteId }) => {
    for (const table of tables)
      await tx.delete(table).where(eq(table.athleteId, athleteId))
  },
})
