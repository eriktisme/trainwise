import { Stack } from 'expo-router'
import { View } from 'react-native'
import { useCSSVariable } from 'uniwind'

import { useIntervals } from './intervals'

// Nothing to coach from without Intervals.icu, so a real Athlete must connect it first; with no answer, nothing is held back.
export function ConnectedStack() {
  const { state } = useIntervals()
  // The sheet's own background shows below its content, over the home indicator.
  const sheet = useCSSVariable('--color-sheet')
  if (state.status === 'checking')
    return <View className="flex-1 bg-background" />
  const mustConnect = state.status === 'not connected' && state.required

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!mustConnect} redirectTo="/connect-intervals">
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="intervals" />
        <Stack.Screen name="goal-events" />
        <Stack.Screen name="goal-event" />
        {/* Development builds only; a release build's link to /changes lands on Home. */}
        <Stack.Protected guard={__DEV__} redirectTo="/">
          <Stack.Screen name="changes" />
        </Stack.Protected>
        <Stack.Screen name="profile" />
        <Stack.Screen
          name="check-thresholds"
          options={{ gestureEnabled: false }}
        />
        <Stack.Screen
          name="account"
          options={{
            presentation: 'formSheet',
            sheetAllowedDetents: 'fitToContents',
            sheetGrabberVisible: true,
            contentStyle: { backgroundColor: String(sheet) },
          }}
        />
      </Stack.Protected>
      {/* Connecting leads on to checking the Thresholds, the second step of setup, once. */}
      <Stack.Protected guard={mustConnect} redirectTo="/check-thresholds">
        <Stack.Screen name="connect-intervals" />
      </Stack.Protected>
    </Stack>
  )
}
