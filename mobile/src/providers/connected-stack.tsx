import { Stack } from 'expo-router'
import { View } from 'react-native'

import { useIntervals } from './intervals'

// Nothing to coach from without Intervals.icu, so a real Athlete must connect it first; with no answer, nothing is held back.
export function ConnectedStack() {
  const { state } = useIntervals()
  if (state.status === 'checking')
    return <View className="flex-1 bg-background" />
  const mustConnect = state.status === 'not connected' && state.required

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!mustConnect} redirectTo="/connect-intervals">
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="intervals" />
        {/* Development builds only; a release build's link to /changes lands on Home. */}
        <Stack.Protected guard={__DEV__} redirectTo="/">
          <Stack.Screen name="changes" />
        </Stack.Protected>
      </Stack.Protected>
      <Stack.Protected guard={mustConnect} redirectTo="/">
        <Stack.Screen name="connect-intervals" />
      </Stack.Protected>
    </Stack>
  )
}
