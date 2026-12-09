import { sql } from 'drizzle-orm'
import type { SQLiteTable } from 'drizzle-orm/sqlite-core'

import type { PhoneDatabase } from '@/update/update'

/**
 * Deletes every row of `table` so that screens hear of it. A DELETE with no
 * WHERE lets SQLite empty the table without calling its change hook, which
 * expo-sqlite's change listener rests on, so a screen would go on showing
 * rows that are gone.
 */
export const clearTable = (db: PhoneDatabase, table: SQLiteTable): void => {
  db.delete(table)
    .where(sql`1 = 1`)
    .run()
}
