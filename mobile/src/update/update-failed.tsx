import { useLiveQuery } from '@/db/live-query'
import { ErrorState } from '@/ui/states'

import { whyNotHere } from './screen-state'
import { readUpdate, UPDATE_TABLES } from './state'

/** What a screen shows in place of its data when the first Update did not bring it, and why. */
export function UpdateFailed({
  title,
  what,
  onRetry,
}: {
  /** What did not come in, such as "Your race did not come in". */
  readonly title: string
  /** The same thing on its own, such as "your race". */
  readonly what: string
  readonly onRetry: () => void
}) {
  const update = useLiveQuery(readUpdate, UPDATE_TABLES)
  return (
    <ErrorState
      {...whyNotHere(update?.failure, { title, what })}
      onRetry={onRetry}
    />
  )
}
