import { Screen } from '@/ui/screen'
import { EmptyState } from '@/ui/states'

// Closed until Stage 3 turns the Coach tab on.
export default function Coach() {
  return (
    <Screen title="Coach">
      <EmptyState
        title="Nothing from the Coach yet"
        message="Ask the Coach about your training here."
      />
    </Screen>
  )
}
