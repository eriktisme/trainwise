import { Stack } from 'expo-router'
import { View } from 'react-native'
import { useCSSVariable } from 'uniwind'

import { useAvailability } from '@/availability/availability-form'
import { MoveBoard } from '@/plan/move-board'
import { useConsents } from '@/consents/consents'
import { useChosenSports } from '@/sports/sports-form'
import { ToastHost } from '@/ui/toast'
import { useFirstUpdate } from '@/update/first-update'

import { useIntervals } from './intervals'

// Clear of the tab bar and the home indicator under it.
const TOAST_BOTTOM = 100

// Nothing to coach from without Intervals.icu, so a real Athlete must connect it first; with no answer, nothing is held back.
export function ConnectedStack() {
  const { state } = useIntervals()
  // The sheet's own background shows below its content, over the home indicator.
  const sheet = useCSSVariable('--color-sheet')
  const firstUpdate = useFirstUpdate()
  const availability = useAvailability()
  const chosenSports = useChosenSports()
  const consents = useConsents()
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
  // Nothing is read before the Athlete agrees; a new phone waits for its first Update to say whether they did, and offline asks anyway.
  const holdingForAgreement = !consents.healthData && firstUpdate === 'waiting'
  const mustAgree = !consents.healthData && firstUpdate !== 'waiting'
  // Asked once TrainWise's answers are on the phone, so one given on another phone is never asked again.
  const mustAnswerAppUse = consents.known && consents.appUse === null

  return (
    <View className="flex-1">
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!holdingForAgreement} redirectTo="first-update">
          <Stack.Protected guard={!mustAgree} redirectTo="setup-health">
            <Stack.Protected
              guard={!mustConnect}
              redirectTo="connect-intervals"
            >
              <Stack.Protected guard={!mustChoose} redirectTo="setup-sports">
                <Stack.Protected
                  guard={!mustSayWhen}
                  redirectTo="setup-availability"
                >
                  <Stack.Protected
                    guard={!mustAnswerAppUse}
                    redirectTo="setup-app-use"
                  >
                    <Stack.Protected guard={!holding} redirectTo="first-update">
                      <Stack.Screen name="(tabs)" />
                      <Stack.Screen name="privacy" />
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
                      {/* The Today widget's way in, which gives way to today's Workout or Home at once. */}
                      <Stack.Screen name="today" />
                      <Stack.Screen
                        name="exercise/[workoutId]/[at]"
                        options={{
                          presentation: 'formSheet',
                          sheetAllowedDetents: 'fitToContents',
                          sheetGrabberVisible: true,
                          contentStyle: { backgroundColor: String(sheet) },
                        }}
                      />
                      <Stack.Screen name="exercise-search/[workoutId]/[at]" />
                      <Stack.Screen name="your-exercises" />
                      <Stack.Screen name="reorder/[workoutId]" />
                      <Stack.Screen
                        name="move-workout/[id]"
                        options={{
                          presentation: 'formSheet',
                          sheetAllowedDetents: [0.75, 1],
                          sheetGrabberVisible: true,
                          contentStyle: { backgroundColor: String(sheet) },
                        }}
                      />
                      <Stack.Screen name="subscribe" />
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
                      <Stack.Screen name="what-to-work-on" />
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
                      <Stack.Protected guard={__DEV__} redirectTo="(tabs)">
                        <Stack.Screen name="changes" />
                      </Stack.Protected>
                    </Stack.Protected>
                  </Stack.Protected>
                  {/* Setup's last step, or asked once at launch of an Athlete who set up before it; answering opens Home. */}
                  <Stack.Protected guard={mustAnswerAppUse} redirectTo="(tabs)">
                    <Stack.Screen
                      name="setup-app-use"
                      options={{ gestureEnabled: false }}
                    />
                  </Stack.Protected>
                </Stack.Protected>
                {/* Offered after choosing strength, before Availability; skipping it is a button, not a swipe back to a choice already saved. */}
                <Stack.Screen
                  name="setup-hevy"
                  options={{ gestureEnabled: false }}
                />
                <Stack.Screen
                  name="setup-exercises"
                  options={{ gestureEnabled: false }}
                />
                {/* The fifth step of setup, reached once the Sports are chosen, so swiping back cannot skip it. */}
                <Stack.Screen
                  name="setup-availability"
                  options={{ gestureEnabled: false }}
                />
              </Stack.Protected>
              <Stack.Screen name="profile" />
              {/* From Your exercises and setup alike, so it sits outside both. */}
              <Stack.Screen
                name="exercise-mark/[id]"
                options={{
                  presentation: 'formSheet',
                  sheetAllowedDetents: 'fitToContents',
                  sheetGrabberVisible: true,
                  contentStyle: { backgroundColor: String(sheet) },
                }}
              />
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
              {/* The fourth step of setup, so swiping back cannot skip it. */}
              <Stack.Screen
                name="setup-sports"
                options={{ gestureEnabled: false }}
              />
            </Stack.Protected>
            {/* Connecting leads on to checking the Thresholds, the third step of setup, once; its button leads on to the fourth, choosing the Sports. */}
            <Stack.Protected guard={mustConnect} redirectTo="check-thresholds">
              <Stack.Screen name="connect-intervals" />
            </Stack.Protected>
          </Stack.Protected>
          {/* Setup's first step, or asked once at launch of an Athlete who set up before it; agreeing leads on to connecting. */}
          <Stack.Protected guard={mustAgree} redirectTo="(tabs)">
            <Stack.Screen
              name="setup-health"
              options={{ gestureEnabled: false }}
            />
          </Stack.Protected>
        </Stack.Protected>
        <Stack.Protected
          guard={holding || holdingForAgreement}
          redirectTo="(tabs)"
        >
          <Stack.Screen
            name="first-update"
            options={{ gestureEnabled: false }}
          />
        </Stack.Protected>
        {/* Open whether or not Intervals.icu is connected, since anyone may take or erase what TrainWise keeps about them. */}
        <Stack.Screen name="export" />
        <Stack.Screen name="download-everything" />
        <Stack.Screen
          name="delete-account"
          options={{ gestureEnabled: false }}
        />
        {/* The ways out for an Athlete who stops during setup. */}
        <Stack.Screen
          name="leave-trainwise"
          options={{
            presentation: 'formSheet',
            sheetAllowedDetents: 'fitToContents',
            sheetGrabberVisible: true,
            contentStyle: { backgroundColor: String(sheet) },
          }}
        />
      </Stack>
      {/* Over every screen: the days a held Workout may go to, and the note with Undo after a change by hand. */}
      <MoveBoard />
      <ToastHost bottom={TOAST_BOTTOM} />
    </View>
  )
}
