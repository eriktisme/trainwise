import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

import type { ExpoConfig } from 'expo/config'

const BUNDLE_ID = 'dev.trainwise.app'

interface DevEnvInfo {
  readonly environments: readonly {
    readonly target: string
    readonly mode: string
    readonly services: Readonly<Record<string, { readonly url?: string }>>
  }[]
}

const PRODUCTION_API_URL = 'https://api.trainwise.dev'

/*
 * Where the app finds the API. EXPO_PUBLIC_API_URL wins; a build on EAS, which
 * sets EAS_BUILD, talks to the production API; in development it is this
 * checkout's local API, which dev-env keeps on the same port across restarts,
 * so nothing is copied by hand. The simulator reaches the Mac's loopback
 * address directly.
 */
const apiUrl = (): string | undefined => {
  if (process.env.EXPO_PUBLIC_API_URL !== undefined)
    return process.env.EXPO_PUBLIC_API_URL
  if (process.env.EAS_BUILD === 'true') return PRODUCTION_API_URL
  try {
    const root = join(__dirname, '..')
    const info = JSON.parse(
      execFileSync(
        join(root, 'node_modules/.bin/dev-env'),
        ['info', '--json'],
        {
          cwd: root,
          encoding: 'utf8',
        }
      )
    ) as DevEnvInfo
    return info.environments.find(
      ({ target, mode }) => target === 'backend' && mode === 'dev'
    )?.services.api?.url
  } catch {
    return undefined
  }
}

/*
 * Inter, built into the app rather than loaded at start, so the first frame
 * already draws in it. Every weight joins one family named Inter, which
 * `--font-sans` in src/global.css names: iOS reads the family from the
 * files, and Android from the definitions below.
 */
const INTER = (
  [
    [400, 'Regular'],
    [500, 'Medium'],
    [600, 'SemiBold'],
    [700, 'Bold'],
  ] as const
).map(([weight, name]) => ({
  weight,
  path: `./node_modules/@expo-google-fonts/inter/${weight}${name}/Inter_${weight}${name}.ttf`,
}))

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
    'expo-secure-store',
    [
      'expo-font',
      {
        ios: { fonts: INTER.map(({ path }) => path) },
        android: { fonts: [{ fontFamily: 'Inter', fontDefinitions: INTER }] },
      },
    ],
    // Sign in with Apple needs a signed build, even on the simulator, and there is no Apple team yet.
    // Turn it back on with the team: the App Store requires it beside Google sign-in.
    ['@clerk/expo', { appleSignIn: false }],
    '@react-native-community/datetimepicker',
    '@clerk/expo-native-components',
    // Uploads source maps on an EAS build when SENTRY_AUTH_TOKEN is set; skipped otherwise.
    [
      '@sentry/react-native/expo',
      {
        organization: process.env.SENTRY_ORG,
        project: process.env.SENTRY_PROJECT,
      },
    ],
  ],
  extra: { apiUrl: apiUrl() },
  experiments: { reactCompiler: true, typedRoutes: true },
})
