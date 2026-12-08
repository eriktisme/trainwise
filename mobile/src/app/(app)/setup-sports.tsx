import { Redirect } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { ScrollView, View } from 'react-native'

import { useAvailability } from '@/availability/availability-form'
import { ImportNotice } from '@/providers/import-notice'
import { SportsForm, useChosenSports } from '@/sports/sports-form'
import { AfterFirstUpdate } from '@/update/first-update'
import { StepProgress } from '@/ui/step-progress'
import { Text } from '@/ui/text'

/**
 * The third step of setup: which Sports the plan trains, ticked from what
 * the Athlete trained lately. An Athlete who set up before it existed is
 * asked once, on its own.
 */
export default function SetupSportsScreen() {
  const held = useChosenSports()
  const availability = useAvailability()
  const [saved, markSaved] = useActionState(() => true, false)
  // An Athlete who already said when they can train set up before this step existed.
  const setUp = availability !== undefined
  // Moves on once the saved choice is on the phone, or the guard that asks for it would send the Athlete straight back.
  if (saved && held !== undefined)
    return <Redirect href={setUp ? '/' : '/setup-availability'} />

  return (
    <View testID="setup-sports" className="flex-1 bg-background pt-safe pb-safe">
      <ScrollView contentContainerClassName="grow gap-4 px-4 pt-5 pb-4">
        {setUp ? null : <StepProgress step={3} of={4} />}
        <ImportNotice />
        <Text variant="title">What do you want to train?</Text>
        <Text variant="caption">
          TrainWise ticked what you trained in Intervals.icu lately. Your plan
          trains only what is ticked, and you can change it any time.
        </Text>
        <AfterFirstUpdate what="the sports you chose before">
          <SportsForm
            saveLabel={setUp ? 'Save' : 'Continue'}
            onSaved={() => startTransition(markSaved)}
          />
        </AfterFirstUpdate>
      </ScrollView>
    </View>
  )
}
