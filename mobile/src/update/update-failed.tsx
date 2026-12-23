import { useLiveQuery } from '@/db/live-query'
import { ErrorState } from '@/ui/states'

import { whyFailed } from './screen-state'
import { readUpdate, UPDATE_TABLES } from './state'

/** What a screen shows in place of its data when the first Update failed other than for want of signal, and why. */
export function UpdateFailed({
  title,
  onRetry,
}: {
  /** What did not come in, such as "Your race did not come in". */
  readonly title: string
  readonly onRetry: () => void
}) {
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  return (
    <ErrorState title={title} message={whyFailed(update)} onRetry={onRetry} />
  )
}
