import { CoachSettingsForm } from '@/coach-settings/coach-settings-form'
import { AfterFirstUpdate } from '@/update/first-update'
import { Screen } from '@/ui/screen'
import { Text } from '@/ui/text'

/** How the Coach reaches the Athlete, and what it does without asking. */
export default function CoachSettingsScreen() {
  return (
    <Screen title="Coach" back="Home">
      <Text variant="caption">
        How the Coach reaches you, and what it does without asking. Your other
        phones follow these.
      </Text>
      <AfterFirstUpdate what="the Coach settings you saved before">
        <CoachSettingsForm />
      </AfterFirstUpdate>
    </Screen>
  )
}
