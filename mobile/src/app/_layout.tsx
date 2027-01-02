import '../global.css'
// Defines the background Update before anything renders, so a launch the system makes for it finds it.
import '@/update/while-closed'

import { ClerkProvider, getClerkInstance, useAuth } from '@clerk/expo'
import { resourceCache } from '@clerk/expo/resource-cache'
import { tokenCache } from '@clerk/expo/token-cache'
import * as Sentry from '@sentry/react-native'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaListener } from 'react-native-safe-area-context'
import { Uniwind } from 'uniwind'

import { settleErasure } from '@/account/erasure'
import { erasureMarker } from '@/account/erasure-marker'
import { reportErrorsTo } from '@/crash-reports/report'
import { scrubBreadcrumb, scrubEvent } from '@/crash-reports/scrub'
import { removeSharedFiles } from '@/export/share-file'
import { noteSignedIn } from '@/product-events/posthog'
import { useScreenViews } from '@/product-events/use-screen-views'

// No DSN in development, so nothing local reaches Sentry.
Sentry.init({
  dsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
  enabled: !__DEV__ && process.env.EXPO_PUBLIC_SENTRY_DSN !== undefined,
  // On, Sentry would be asked to work out an IP address.
  sendDefaultPii: false,
  beforeSend: scrubEvent,
  beforeBreadcrumb: scrubBreadcrumb,
  // The iPhone's own record of each request keeps its URL, which can hold an ID.
  enableNetworkBreadcrumbs: false,
})
reportErrorsTo(Sentry.captureException)

const publishableKey: string = (() => {
  const key = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY
  if (key === undefined || key === '')
    throw new Error(
      'Set EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY in mobile/.env, as mobile/README.md describes.'
    )
  return key
})()

const clerkOptions = {
  publishableKey,
  tokenCache,
  // Keeps who is signed in on the phone, so the app opens with no signal; without it, Clerk never finishes loading there.
  __experimental_resourceCache: resourceCache,
}

// What Clerk stands in with when it has neither an answer nor anything kept, which says nothing of who is signed in.
const UNKNOWN_CLIENT = 'client_DUMMY_ID'

// Who was signed in when Clerk last said, or undefined before it has.
let signedIn: string | null | undefined

// What a share left when the app was closed under it.
removeSharedFiles()

// The same options ClerkProvider passes, so this is its one instance; who is signed in settles an unfinished erasure, out of render.
getClerkInstance(clerkOptions).addListener(({ client, user }) => {
  // Undefined while Clerk loads; null once signed out.
  if (user === undefined || client.id === UNKNOWN_CLIENT) return
  settleErasure(erasureMarker, user?.id ?? null)
  // Someone signed out a moment ago, so this is signing in, not opening the app signed in.
  if (user !== null && signedIn === null) noteSignedIn(user.id)
  signedIn = user?.id ?? null
})

/*
 * A session with tasks still to finish, such as choosing a username, counts
 * as signed out here, so the sign-in screen stays until Clerk is done with it.
 */
function Routes() {
  const { isLoaded, isSignedIn } = useAuth()
  useScreenViews()

  // The native splash screen stays up until Clerk knows who is here.
  if (!isLoaded) return null

  return (
    // Each guard names the route of this Stack a closed one gives way to, in
    // the same render: left to itself, Expo Router put a signed-out person
    // on the gallery, and a link there shows an empty screen until it runs.
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={isSignedIn} redirectTo="sign-in">
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!isSignedIn} redirectTo="(app)">
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      {/*
       * The component gallery, signed in or not, in development builds only.
       * Metro sets `__DEV__` to false in a release build, so the guard
       * closes and a link to /gallery lands on the first screen instead.
       */}
      <Stack.Protected guard={__DEV__} redirectTo="(app)">
        <Stack.Screen name="gallery" />
      </Stack.Protected>
    </Stack>
  )
}

function Layout() {
  return (
    // Hands Uniwind the screen's safe area, so any View can use pt-safe and the like.
    <SafeAreaListener
      onChange={({ insets }) => Uniwind.updateInsets(insets)}
      style={{ flex: 1 }}
    >
      {/* Lets a row slide aside to uncover its actions, as a Conversation's do. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <ClerkProvider {...clerkOptions}>
          <Routes />
          <StatusBar style="auto" />
        </ClerkProvider>
      </GestureHandlerRootView>
    </SafeAreaListener>
  )
}

export default Sentry.wrap(Layout)
