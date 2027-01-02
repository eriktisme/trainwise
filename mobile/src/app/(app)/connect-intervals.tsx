import { router } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { ScrollView, View } from 'react-native'

import type { NotConnected } from '@/providers/approval'
import { useIntervals } from '@/providers/intervals'
import { INTERVALS_ACCESS } from '@/providers/intervals-settings'
import { Button } from '@/ui/button'
import { SETUP_STEPS } from '@/setup/steps'
import { NumberedSteps } from '@/ui/numbered-steps'
import { ErrorState, LoadingState } from '@/ui/states'
import { StepProgress } from '@/ui/step-progress'
import { Text } from '@/ui/text'

const WHY_NOT: Record<NotConnected, { title: string; message: string }> = {
  cancelled: {
    title: 'You closed Intervals.icu before approving',
    message: 'Nothing was shared. Try again whenever you are ready.',
  },
  declined: {
    title: 'Access was not approved',
    message:
      'Nothing was shared. TrainWise needs your training to coach you, so approve access to carry on.',
  },
  failed: {
    title: 'Intervals.icu did not answer',
    message:
      'Nothing was shared. This is usually brief, so try again in a minute.',
  },
}

/** The second step of setup, and where it comes back to when connecting did not work. */
export default function ConnectIntervalsScreen() {
  const { connect } = useIntervals()
  const [notConnected, connectNow, connecting] = useActionState<
    NotConnected | undefined
  >(() => connect(), undefined)
  const whyNot = notConnected === undefined ? undefined : WHY_NOT[notConnected]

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
