import { useDatabase } from '@/db/context'
import { Placeholder, PlaceholderRows } from '@/ui/placeholder'
import { EmptyState } from '@/ui/states'
import { Waiting } from '@/ui/waiting'

import { updateNow } from './background'
import type { ScreenState } from './screen-state'
import { UpdateFailed } from './update-failed'

/**
 * What a screen shows in place of its data while it has none: the first
 * Update on its way, why it did not arrive, or that there is nothing yet.
 */
export function NotYet({
  state,
  empty,
}: {
  readonly state: Exclude<ScreenState, 'ready'>
  /** What will appear here once there is something, for the empty state. */
  readonly empty: { readonly title: string; readonly message: string }
}) {
  const db = useDatabase()
  const retry = () => void updateNow(db)
  const shown = {
    loading: null,
    failed: (
      <UpdateFailed
        title="Your Activities did not come in"
        what="your Activities"
        onRetry={retry}
      />
    ),
    empty: <EmptyState title={empty.title} message={empty.message} />,
  }
  return (
    <Waiting
      waiting={state === 'loading'}
      placeholder={
        <Placeholder label="Bringing in your Activities">
          <PlaceholderRows rows={5} />
        </Placeholder>
      }
      longer="Bringing in your Activities is taking longer than usual. They show here once they arrive."
    >
      {shown[state]}
    </Waiting>
  )
}
