import type { ExpoConfig } from 'expo/config'

const BUNDLE_ID = 'dev.trainwise.app'

export default (): ExpoConfig => ({
  name: 'TrainWise',
  slug: 'trainwise',
  scheme: 'trainwise',
  version: '0.0.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  ios: { bundleIdentifier: BUNDLE_ID, supportsTablet: false },
  android: { package: BUNDLE_ID },
  plugins: [
    'expo-router',
    // Uploads source maps on an EAS build when SENTRY_AUTH_TOKEN is set; skipped otherwise.
    [
      '@sentry/react-native/expo',
      {
        organization: process.env.SENTRY_ORG,
        project: process.env.SENTRY_PROJECT,
      },
    ],
  ],
  experiments: { typedRoutes: true },
})
