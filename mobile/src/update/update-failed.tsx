import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import { updateState } from '@/db/schema'
import { ErrorState } from '@/ui/states'

import { whyFailed } from './screen-state'

const readUpdateState = (db: Database) => db.select().from(updateState).get()

const TABLES = [updateState]

/** What a screen shows in place of its data when the first Update failed other than for want of signal, and why. */
export function UpdateFailed({
  title,
  onRetry,
}: {
  /** What did not come in, such as "Your race did not come in". */
  readonly title: string
  readonly onRetry: () => void
}) {
  const update = useLiveQuery(readUpdateState, TABLES)
  return (
    <ErrorState title={title} message={whyFailed(update)} onRetry={onRetry} />
  )
}
