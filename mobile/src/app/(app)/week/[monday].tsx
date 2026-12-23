import { useLocalSearchParams } from 'expo-router'

import { PlanWeek } from '@/plan/plan-week'
import { usePlans } from '@/plan/use-plans'
import { Screen } from '@/ui/screen'
import { EmptyState } from '@/ui/states'

/** One Week of the plan, opened over the screen it was tapped on, so the link back returns there. */
export default function WeekScreen() {
  const { monday, from } = useLocalSearchParams<{
    monday: string
    /** The screen it was opened from, such as a Phase, for the link back. */
    from?: string
  }>()
  const { current, draft, today } = usePlans()
  // Before a first approval the Draft is the plan the Season view shows.
  const plan = current ?? draft
  return (
    <Screen title="Week" back={from ?? 'Plan'}>
      {plan === undefined ? (
        <EmptyState
          title="This week is no longer in your plan"
          message="Your plan changed since it opened. The Plan tab shows your season as it is."
        />
      ) : (
        <PlanWeek
          plan={plan}
          isCurrent={plan === current}
          monday={monday}
          today={today}
          from="Week"
        />
      )}
    </Screen>
  )
}
