import type { Activity, UpdatePage } from '@repo/contracts'
import { and, eq, inArray } from 'drizzle-orm'
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core'

import type { ApiResult } from '@/api/client'
import * as schema from '@/db/schema'
import { COMMAND_APPLIES } from '@/outbox/commands'
import { type AnyApplies, hasPending, rebuild } from '@/outbox/replay'

export type PhoneDatabase = BaseSQLiteDatabase<'sync', unknown, typeof schema>

type Failure = Extract<ApiResult<unknown>, { ok: false }>

export type UpdateOutcome = { readonly ok: true } | Failure

const UPDATE_STATE_ID = 1

const toRow = (activity: Activity): typeof schema.activities.$inferInsert => ({
  id: activity.id,
  sport: activity.sport,
  name: activity.name,
  startedAt: new Date(activity.startedAt),
  durationSeconds: activity.durationSeconds,
  distanceMeters: activity.distanceMeters,
})

const readUpdateState = (db: PhoneDatabase) =>
  db
    .select()
    .from(schema.updateState)
    .where(eq(schema.updateState.id, UPDATE_STATE_ID))
    .get()

const writeUpdateState = (
  db: PhoneDatabase,
  state: Omit<typeof schema.updateState.$inferInsert, 'id'>
) =>
  db
    .insert(schema.updateState)
    .values({ id: UPDATE_STATE_ID, ...state })
    .onConflictDoUpdate({ target: schema.updateState.id, set: state })
    .run()

const acceptedIds = (db: PhoneDatabase): string[] =>
  db
    .select({ id: schema.outbox.id })
    .from(schema.outbox)
    .where(eq(schema.outbox.status, 'accepted'))
    .all()
    .map(({ id }) => id)

/**
 * Stores one page of changes and its cursor together, so a phone that loses
 * signal between pages carries on from the last page it stored. The last page
 * also drops the Commands `settled` names, accepted before this Update began,
 * since what TrainWise made of them has now arrived.
 */
export const storePage = (
  db: PhoneDatabase,
  page: UpdatePage,
  {
    now,
    settled,
    applies,
  }: {
    readonly now: Date
    readonly settled: readonly string[]
    readonly applies: AnyApplies
  }
): void => {
  db.transaction((tx) => {
    const pending = hasPending(tx)
    // Into both, so with nothing pending the shown table needs no rebuild.
    for (const table of [schema.confirmedActivities, schema.activities]) {
      for (const activity of page.activities.changed) {
        const row = toRow(activity)
        tx.insert(table)
          .values(row)
          .onConflictDoUpdate({ target: table.id, set: row })
          .run()
      }
      if (page.activities.removed.length > 0)
        tx.delete(table).where(inArray(table.id, page.activities.removed)).run()
    }
    if (!page.hasMore && settled.length > 0)
      tx.delete(schema.outbox)
        .where(
          and(
            inArray(schema.outbox.id, [...settled]),
            eq(schema.outbox.status, 'accepted')
          )
        )
        .run()
    if (pending) rebuild(tx, applies)
    // Updated only once caught up, so a screen never claims to be current halfway through.
    writeUpdateState(
      tx,
      page.hasMore
        ? { cursor: page.cursor, failure: null }
        : { cursor: page.cursor, failure: null, updatedAt: now }
    )
  })
}

/**
 * Updates the phone: asks the API for everything that changed since the last
 * Update, page by page, and stores each page as it arrives.
 */
export const runUpdate = async ({
  db,
  fetchPage,
  applies = COMMAND_APPLIES,
  now = () => new Date(),
}: {
  readonly db: PhoneDatabase
  readonly fetchPage: (cursor: string | null) => Promise<ApiResult<UpdatePage>>
  readonly applies?: AnyApplies
  readonly now?: () => Date
}): Promise<UpdateOutcome> => {
  // Only these: one accepted while the Update runs may come after the pages it fetches.
  const settled = acceptedIds(db)
  const fail = (failure: Failure): Failure => {
    writeUpdateState(db, { failure: failure.reason })
    return failure
  }
  for (;;) {
    const cursor = readUpdateState(db)?.cursor ?? null
    const result = await fetchPage(cursor)
    if (!result.ok) return fail(result)
    // A page that promises more without moving on would have the phone ask forever.
    if (result.data.hasMore && result.data.cursor === cursor)
      return fail({ ok: false, reason: 'failed' })
    storePage(db, result.data, { now: now(), settled, applies })
    if (!result.data.hasMore) return { ok: true }
  }
}
