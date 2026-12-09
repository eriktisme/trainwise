import { Redirect } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { ScrollView, View } from 'react-native'

import {
  AvailabilityForm,
  useAvailability,
} from '@/availability/availability-form'
import { ImportNotice } from '@/providers/import-notice'
import { AfterFirstUpdate } from '@/update/first-update'
import { StepProgress } from '@/ui/step-progress'
import { Text } from '@/ui/text'

/**
 * The fourth and last step of setup: when the Athlete can usually train,
 * asked while their history arrives, since no plan fits without it.
 */
export default function SetupAvailabilityScreen() {
  const held = useAvailability()
  const [saved, markSaved] = useActionState(() => true, false)
  // Home opens once the saved Availability is on the phone, or the guard that asks for it would send the Athlete straight back.
  if (saved && held !== undefined) return <Redirect href="/" />

  return (
    <View
      testID="setup-availability"
      className="flex-1 bg-background pt-safe pb-safe"
    >
      <ScrollView contentContainerClassName="gap-4 px-4 pt-5 pb-4">
        <StepProgress step={4} of={4} />
        <ImportNotice />
        <Text variant="title">When can you train?</Text>
        <Text variant="caption">
          Your plan fits these hours, days and times. You can change them any
          time.
        </Text>
        <AfterFirstUpdate what="the days and times you saved before">
          <AvailabilityForm
            saveLabel="Save and finish"
            onSaved={() => startTransition(markSaved)}
          />
        </AfterFirstUpdate>
      </ScrollView>
    </View>
  )
}
