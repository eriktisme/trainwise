import { Screen } from '@/ui/screen'
import { EmptyState } from '@/ui/states'

// Closed until Stage 2 turns the Plan tab on.
export default function Plan() {
  return (
    <Screen title="Plan">
      <EmptyState
        title="No plan yet"
        message="Your season plan and this week's Workouts show up here."
      />
    </Screen>
  )
}
