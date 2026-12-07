import { Screen } from '@/ui/screen'
import { EmptyState } from '@/ui/states'

export default function Analytics() {
  return (
    <Screen title="Analytics">
      <EmptyState
        title="No analytics yet"
        message="Your fitness, fatigue and form show up here once your training history is in."
      />
    </Screen>
  )
}
