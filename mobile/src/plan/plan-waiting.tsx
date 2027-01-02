import type { ReactNode } from 'react'

import { Placeholder } from '@/ui/placeholder'
import { Waiting } from '@/ui/waiting'

/** The wait for the first Season Plan, for each screen that reads it: `shape` stands where its part goes. */
export function PlanWaiting({
  waiting,
  shape,
  children,
}: {
  readonly waiting: boolean
  /** `PlaceholderBlock`s laid out like what the screen shows of the plan. */
  readonly shape: ReactNode
  /** What shows once the wait is over without a plan. */
  readonly children: ReactNode
}) {
  return (
    <Waiting
      waiting={waiting}
      placeholder={
        <Placeholder label="Bringing in your season plan">{shape}</Placeholder>
      }
      longer="Bringing in your season plan is taking longer than usual. It shows here once it arrives."
    >
      {children}
    </Waiting>
  )
}
