import '../global.css'

import { ClerkProvider, useAuth } from '@clerk/expo'
import { tokenCache } from '@clerk/expo/token-cache'
import * as Sentry from '@sentry/react-native'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'

// No DSN in development, so nothing local reaches Sentry.
Sentry.init({
  dsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
  enabled: !__DEV__ && process.env.EXPO_PUBLIC_SENTRY_DSN !== undefined,
})

const publishableKey: string = (() => {
  const key = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY
  if (key === undefined || key === '')
    throw new Error(
      'Set EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY in mobile/.env, as mobile/README.md describes.'
    )
  return key
})()

/*
 * A session with tasks still to finish, such as choosing a username, counts
 * as signed out here, so the sign-in screen stays until Clerk is done with it.
 */
function Routes() {
  const { isLoaded, isSignedIn } = useAuth()

  // The native splash screen stays up until Clerk knows who is here.
  if (!isLoaded) return null

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={isSignedIn}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!isSignedIn}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
    </Stack>
  )
}

function Layout() {
  return (
    <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
      <Routes />
      <StatusBar style="auto" />
    </ClerkProvider>
  )
}

export default Sentry.wrap(Layout)
