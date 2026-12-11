import type { RecordWellness } from '@repo/contracts'

import { appleHealthSent } from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

const remember = (
  tx: PhoneDatabase,
  { values }: RecordWellness,
  accepted: boolean
): void => {
  for (const value of values)
    tx.insert(appleHealthSent)
      .values({ ...value, accepted })
      .onConflictDoUpdate({
        target: [appleHealthSent.day, appleHealthSent.measure],
        set: { value: value.value, accepted },
      })
      .run()
}

/** Remembers the values TrainWise accepted, so the screen says what it received and a later read sends only what changed. */
export const rememberAccepted = (
  tx: PhoneDatabase,
  wellness: RecordWellness
): void => remember(tx, wellness, true)

/** Remembers the values the Athlete gave up sending as a stuck change, so a read never sends them again until they change. */
export const rememberDiscarded = (
  tx: PhoneDatabase,
  wellness: RecordWellness
): void => remember(tx, wellness, false)
