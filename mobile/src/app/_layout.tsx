import '../global.css'

import * as Sentry from '@sentry/react-native'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'

// No DSN in development, so nothing local reaches Sentry.
Sentry.init({
  dsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
  enabled: !__DEV__ && process.env.EXPO_PUBLIC_SENTRY_DSN !== undefined,
  sendDefaultPii: false,
})

function Layout() {
  return (
    <>
      <Stack screenOptions={{ headerShown: false }} />
      <StatusBar style="auto" />
    </>
  )
}

export default Sentry.wrap(Layout)
