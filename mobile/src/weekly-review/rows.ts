import type { WeeklyReview } from '@repo/contracts'

import { clearTable } from '@/db/clear'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

export type WeeklyReviewRow = Omit<
  typeof schema.weeklyReview.$inferSelect,
  'one'
>

const ONE = 1

/** Replaces the phone's Weekly Review with the last Update page's, or takes it away when the page says there is none. */
export const replaceWeeklyReview = (
  tx: PhoneDatabase,
  review: WeeklyReview | null
): void => {
  const held = tx.select().from(schema.weeklyReview).get()
  if (review === null) {
    if (held !== undefined) clearTable(tx, schema.weeklyReview)
    return
  }
  const row = { one: ONE, ...review }
  // The same as the phone holds is left alone, so Home and the screen never redraw for nothing.
  if (JSON.stringify(held) === JSON.stringify(row)) return
  clearTable(tx, schema.weeklyReview)
  tx.insert(schema.weeklyReview).values(row).run()
}

export const WEEKLY_REVIEW_TABLES = [schema.weeklyReview]

/** The Weekly Review the last Update brought, or undefined with none. */
export const readWeeklyReview = (
  db: PhoneDatabase
): WeeklyReviewRow | undefined => {
  const row = db.select().from(schema.weeklyReview).get()
  if (row === undefined) return undefined
  const { one: _one, ...review } = row
  return review
}
