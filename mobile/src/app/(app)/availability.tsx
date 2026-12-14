import { useLocalSearchParams } from 'expo-router'

import { AvailabilityForm } from '@/availability/availability-form'
import { formatHours } from '@/format/format'
import { AfterFirstUpdate } from '@/update/first-update'
import { useSavedConfirmation } from '@/ui/saved'
import { Screen } from '@/ui/screen'
import { Text } from '@/ui/text'

/** When and how much the Athlete can usually train, which every plan fits. */
export default function AvailabilityScreen() {
  // The Athlete stays to see the new days and times kept, and goes back when ready.
  const { confirm, mark } = useSavedConfirmation()
  const { hours, from } = useLocalSearchParams<{
    /** Hours a week more, or fewer when negative, filled in from a what-if. */
    hours?: string
    /** The screen it was opened from, named in the link back. */
    from?: string
  }>()
  const more = Number(hours ?? 0)
  const moreHours = Number.isFinite(more) ? more : 0
  return (
    <Screen title="When you can train" back={from ?? 'Home'}>
      <Text variant="caption">
        Your plan fits these hours, days and times. Change them whenever your
        week changes.
      </Text>
      {moreHours === 0 ? null : (
        <Text testID="availability-from-what-if">
          {`Filled in with ${formatHours(Math.abs(moreHours))} ${moreHours > 0 ? 'more' : 'less'} a week, as your what-if asked. Save it, and TrainWise drafts your season again for you to approve.`}
        </Text>
      )}
      <AfterFirstUpdate what="the days and times you saved before">
        <AvailabilityForm
          saveLabel="Save"
          onSaved={confirm}
          saved={mark}
          moreHours={moreHours}
        />
      </AfterFirstUpdate>
    </Screen>
  )
}
