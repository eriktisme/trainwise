import { AvailabilityForm } from '@/availability/availability-form'
import { AfterFirstUpdate } from '@/update/first-update'
import { useSavedConfirmation } from '@/ui/saved'
import { Screen } from '@/ui/screen'
import { Text } from '@/ui/text'

/** When and how much the Athlete can usually train, which every plan fits. */
export default function AvailabilityScreen() {
  // The Athlete stays to see the new days and times kept, and goes back when ready.
  const { confirm, mark } = useSavedConfirmation()
  return (
    <Screen title="When you can train" back="Home">
      <Text variant="caption">
        Your plan fits these hours, days and times. Change them whenever your
        week changes.
      </Text>
      <AfterFirstUpdate what="the days and times you saved before">
        <AvailabilityForm saveLabel="Save" onSaved={confirm} saved={mark} />
      </AfterFirstUpdate>
    </Screen>
  )
}
