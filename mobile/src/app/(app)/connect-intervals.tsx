import { router } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { ScrollView, View } from 'react-native'

import { useIntervals } from '@/providers/intervals'
import {
  INTERVALS_ACCESS,
  intervalsWhyNot,
} from '@/providers/intervals-settings'
import type { NotDone } from '@/providers/why-not'
import { Button } from '@/ui/button'
import { SETUP_STEPS } from '@/setup/steps'
import { NumberedSteps } from '@/ui/numbered-steps'
import { ErrorState, LoadingState } from '@/ui/states'
import { StepProgress } from '@/ui/step-progress'
import { Text } from '@/ui/text'

/** The second step of setup, and where it comes back to when connecting did not work. */
export default function ConnectIntervalsScreen() {
  const { standing, connect } = useIntervals()
  const [outcome, connectNow, connecting] = useActionState<NotDone | undefined>(
    () => connect(),
    undefined
  )
  const notConnected = standing(outcome)
  const whyNot =
    notConnected === undefined ? undefined : intervalsWhyNot(notConnected)

  return (
    <View
      testID="connect-intervals"
      className="flex-1 bg-background pt-safe pb-safe"
    >
      <ScrollView contentContainerClassName="gap-4 px-4 pt-5 pb-4">
        <StepProgress step={2} of={SETUP_STEPS.length} />
        {whyNot === undefined ? null : (
          <ErrorState title={whyNot.title} message={whyNot.message} />
        )}
        <Text variant="title">Connect Intervals.icu</Text>
        {whyNot === undefined ? (
          <>
            <Text>
              Your Garmin already sends every activity to Intervals.icu.
              Connecting it lets your plan start from the training you have
              really done.
            </Text>
            <NumberedSteps
              title="Six steps, about five minutes"
              steps={SETUP_STEPS}
              current={2}
            />
          </>
        ) : (
          <Text>
            Without your training history there is nothing to coach from, so
            this step cannot be skipped.
          </Text>
        )}
        <Text variant="caption">
          {`${INTERVALS_ACCESS} You can disconnect at any time.`}
        </Text>
      </ScrollView>
      <View className="gap-3 px-4 pt-2 pb-4">
        {connecting ? (
          <LoadingState label="Waiting for Intervals.icu" />
        ) : (
          <>
            <Button
              testID="connect"
              label={
                whyNot === undefined ? 'Connect Intervals.icu' : 'Try again'
              }
              onPress={() => startTransition(connectNow)}
            />
            <Button
              testID="leave-trainwise"
              variant="outline"
              label="Leave TrainWise"
              onPress={() => router.push('/leave-trainwise')}
            />
          </>
        )}
      </View>
    </View>
  )
}
