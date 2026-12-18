import { Redirect, router } from 'expo-router'
import { startTransition, useActionState } from 'react'
import { ScrollView, View } from 'react-native'

import type { NotConnected } from '@/providers/approval'
import { useHevy } from '@/providers/hevy'
import { HEVY_ACCESS, HEVY_WHY_NOT } from '@/providers/hevy-settings'
import { Button } from '@/ui/button'
import { ErrorState, LoadingState } from '@/ui/states'
import { StepProgress } from '@/ui/step-progress'
import { Text } from '@/ui/text'

/**
 * Part of the fourth step of setup, after choosing strength: connecting Hevy,
 * where the strength sessions go. Hevy is optional, so it can be skipped and
 * connected later from Connections in the account menu.
 */
export default function SetupHevyScreen() {
  const { state, connect } = useHevy()
  const [notConnected, connectNow, connecting] = useActionState<
    NotConnected | undefined
  >(() => connect(), undefined)
  if (state.status === 'connected')
    return <Redirect href="/setup-availability" />
  const whyNot =
    notConnected === undefined ? undefined : HEVY_WHY_NOT[notConnected]

  return (
    <View testID="setup-hevy" className="flex-1 bg-background pt-safe pb-safe">
      <ScrollView contentContainerClassName="gap-4 px-4 pt-5 pb-4">
        <StepProgress step={4} of={6} />
        {whyNot === undefined ? null : (
          <ErrorState title={whyNot.title} message={whyNot.message} />
        )}
        <Text variant="title">Lift with Hevy?</Text>
        <Text>
          Connect Hevy and your strength sessions wait there as routines, with
          every set and weight, and the workouts you finish come back here.
        </Text>
        <Text variant="caption">
          {`${HEVY_ACCESS} You can connect it later from Connections in your account, or disconnect at any time.`}
        </Text>
      </ScrollView>
      <View className="gap-2 px-4 pt-2 pb-4">
        {connecting ? (
          <LoadingState label="Waiting for Hevy" />
        ) : (
          <>
            <Button
              testID="connect-hevy"
              label={whyNot === undefined ? 'Connect Hevy' : 'Try again'}
              onPress={() => startTransition(connectNow)}
            />
            <Button
              testID="skip-hevy"
              label="Not now"
              variant="plain"
              onPress={() => router.replace('/setup-availability')}
            />
          </>
        )}
      </View>
    </View>
  )
}
