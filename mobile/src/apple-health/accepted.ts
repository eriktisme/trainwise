import type { RecordWellness } from '@repo/contracts'

import { appleHealthSent } from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

/** Remembers the values TrainWise accepted, so the screen says what it received and a later read sends only what changed. */
export const rememberAccepted = (
  tx: PhoneDatabase,
  { values }: RecordWellness
): void => {
  for (const value of values)
    tx.insert(appleHealthSent)
      .values(value)
      .onConflictDoUpdate({
        target: [appleHealthSent.day, appleHealthSent.measure],
        set: { value: value.value },
      })
      .run()
}
