import { Stack } from 'expo-router'
import { View } from 'react-native'
import { useCSSVariable } from 'uniwind'

import { useAvailability } from '@/availability/availability-form'
import { useChosenSports } from '@/sports/sports-form'
import { useFirstUpdate } from '@/update/first-update'

import { useIntervals } from './intervals'

// Nothing to coach from without Intervals.icu, so a real Athlete must connect it first; with no answer, nothing is held back.
export function ConnectedStack() {
  const { state } = useIntervals()
  // The sheet's own background shows below its content, over the home indicator.
  const sheet = useCSSVariable('--color-sheet')
  const firstUpdate = useFirstUpdate()
  const availability = useAvailability()
  const chosenSports = useChosenSports()
  if (state.status === 'checking')
    return <View className="flex-1 bg-background" />
  const mustConnect = state.status === 'not connected' && state.required
  // No plan fits without it; asked only once the first Update shows none was saved, so a reinstall is never sent back.
  const mustSayWhen =
    state.status === 'connected' &&
    firstUpdate === 'done' &&
    availability === undefined
  // Asked the same way, before Availability, and once of an Athlete who set up before this step existed.
  const mustChoose =
    state.status === 'connected' &&
    firstUpdate === 'done' &&
    chosenSports === undefined
  // Until then nothing says whether setup must ask, and tabs a guard takes away underneath leave their bar catching the next screen's taps.
  const holding = state.status === 'connected' && firstUpdate === 'waiting'

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!mustConnect} redirectTo="/connect-intervals">
        <Stack.Protected guard={!mustChoose} redirectTo="/setup-sports">
          <Stack.Protected
            guard={!mustSayWhen}
            redirectTo="/setup-availability"
          >
            <Stack.Protected guard={!holding} redirectTo="/first-update">
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="intervals" />
              <Stack.Screen name="hevy" />
              <Stack.Screen name="apple-health" />
              <Stack.Screen name="goal-events" />
              <Stack.Screen name="goal-event" />
              <Stack.Screen name="availability" />
              <Stack.Screen name="sports" />
              <Stack.Screen name="coach-settings" />
              <Stack.Screen name="time-off/index" />
              <Stack.Screen name="time-off/add" />
              <Stack.Screen name="time-off/[id]" />
              <Stack.Screen name="workout/[id]" />
              <Stack.Screen name="proposal/[id]" />
              <Stack.Screen name="race/[id]" />
              <Stack.Screen name="phase/[index]" />
              <Stack.Screen name="draft/index" />
              <Stack.Screen name="draft/phase/[index]" />
              <Stack.Screen name="draft/week/[monday]" />
              <Stack.Screen name="threshold-proposal/[id]" />
              <Stack.Screen name="what-if/index" />
              <Stack.Screen name="what-if/answer" />
              <Stack.Screen
                name="what-if/ask"
                options={{
                  presentation: 'formSheet',
                  sheetAllowedDetents: 'fitToContents',
                  sheetGrabberVisible: true,
                  contentStyle: { backgroundColor: String(sheet) },
                }}
              />
              <Stack.Screen name="conversation/[id]" />
              <Stack.Screen name="archived-conversations" />
              <Stack.Screen name="readiness" />
              <Stack.Screen name="forecasts" />
              <Stack.Screen name="bests" />
              <Stack.Screen name="getting-fitter" />
              <Stack.Screen name="easy-and-hard" />
              <Stack.Screen name="fitness-and-fatigue" />
              <Stack.Screen name="weekly-review" />
              <Stack.Screen name="waiting" />
              <Stack.Screen
                name="threshold-approved/[id]"
                options={{
                  presentation: 'formSheet',
                  sheetAllowedDetents: 'fitToContents',
                  sheetGrabberVisible: true,
                  contentStyle: { backgroundColor: String(sheet) },
                }}
              />
              <Stack.Screen
                name="insight/[id]"
                options={{
                  presentation: 'formSheet',
                  sheetAllowedDetents: 'fitToContents',
                  sheetGrabberVisible: true,
                  contentStyle: { backgroundColor: String(sheet) },
                }}
              />
              <Stack.Screen
                name="workout-review/[id]"
                options={{
                  presentation: 'formSheet',
                  sheetAllowedDetents: 'fitToContents',
                  sheetGrabberVisible: true,
                  contentStyle: { backgroundColor: String(sheet) },
                }}
              />
              <Stack.Screen
                name="tell"
                options={{
                  presentation: 'formSheet',
                  sheetAllowedDetents: 'fitToContents',
                  sheetGrabberVisible: true,
                  contentStyle: { backgroundColor: String(sheet) },
                }}
              />
              <Stack.Screen
                name="pain"
                options={{
                  presentation: 'formSheet',
                  sheetAllowedDetents: 'fitToContents',
                  sheetGrabberVisible: true,
                  contentStyle: { backgroundColor: String(sheet) },
                }}
              />
              {/* Development builds only; a release build's link to /changes lands on Home. */}
              <Stack.Protected guard={__DEV__} redirectTo="/">
                <Stack.Screen name="changes" />
              </Stack.Protected>
            </Stack.Protected>
          </Stack.Protected>
          {/* Offered after choosing strength, before the last step; skipping it is a button, not a swipe back to a choice already saved. */}
          <Stack.Screen name="setup-hevy" options={{ gestureEnabled: false }} />
          {/* The last step of setup, reached once the Sports are chosen, so swiping back cannot skip it. */}
          <Stack.Screen
            name="setup-availability"
            options={{ gestureEnabled: false }}
          />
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
        <Stack.Protected guard={holding} redirectTo="/">
          <Stack.Screen
            name="first-update"
            options={{ gestureEnabled: false }}
          />
        </Stack.Protected>
        {/* The third step of setup, so swiping back cannot skip it. */}
        <Stack.Screen name="setup-sports" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      {/* Open whether or not Intervals.icu is connected, since anyone may erase their account. */}
      <Stack.Screen name="delete-account" options={{ gestureEnabled: false }} />
      {/* Connecting leads on to checking the Thresholds, the second step of setup, once; its button leads on to the third, choosing the Sports. */}
      <Stack.Protected guard={mustConnect} redirectTo="/check-thresholds">
        <Stack.Screen name="connect-intervals" />
      </Stack.Protected>
    </Stack>
  )
}
