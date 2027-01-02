import { eq } from 'drizzle-orm'

import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

type Status = typeof schema.intervalsConnection.$inferSelect.status

const ROW_ID = 1

/** Keeps TrainWise's latest answer, so the next start with no signal can still say it. */
export const rememberConnection = (db: PhoneDatabase, status: Status): void => {
  db.insert(schema.intervalsConnection)
    .values({ id: ROW_ID, status })
    .onConflictDoUpdate({
      target: schema.intervalsConnection.id,
      set: { status },
    })
    .run()
}

/** The last answer this phone had, or undefined if it never had one. */
export const rememberedConnection = (db: PhoneDatabase): Status | undefined =>
  db
    .select({ status: schema.intervalsConnection.status })
    .from(schema.intervalsConnection)
    .where(eq(schema.intervalsConnection.id, ROW_ID))
    .get()?.status
