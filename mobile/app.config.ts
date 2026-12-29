import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { ExpoConfig } from 'expo/config'
import {
  IOSConfig,
  withDangerousMod,
  type ConfigPlugin,
} from 'expo/config-plugins'

// With its extension: Expo loads this file through Node, which resolves no other way.
import {
  type DevEnvInfo,
  localApiUrl,
  localRevenueCatUrl,
} from './src/api/local-url.ts'

const BUNDLE_ID = 'dev.trainwise.app'

/*
 * Pod install pins the absolute path of the Node it ran with in ios/.xcode.env.local,
 * which breaks the build once that Node is gone, as with fnm's per-shell paths or a version switch.
 * Writing the file first, before pod install, makes Xcode find Node on PATH at each build.
 */
const withNodeFromPath: ConfigPlugin = (config) =>
  withDangerousMod(config, [
    'ios',
    async (modConfig) => {
      await writeFile(
        join(modConfig.modRequest.platformProjectRoot, '.xcode.env.local'),
        'export NODE_BINARY=$(command -v node)\n'
      )
      return modConfig
    },
  ])

// Lets a run from Xcode buy TrainWise.storekit's subscriptions on the simulator; only the scheme names the file, so no build ships it.
const withStoreKitConfiguration: ConfigPlugin = (config) =>
  withDangerousMod(config, [
    'ios',
    async (modConfig) => {
      const [path] = IOSConfig.Paths.findSchemePaths(
        modConfig.modRequest.projectRoot
      )
      if (path === undefined) throw new Error('The iOS project has no scheme.')
      const scheme = await readFile(path, 'utf8')
      if (!scheme.includes('StoreKitConfigurationFileReference'))
        await writeFile(
          path,
          scheme.replace(
            '</LaunchAction>',
            '<StoreKitConfigurationFileReference identifier = "../../TrainWise.storekit"></StoreKitConfigurationFileReference></LaunchAction>'
          )
        )
      return modConfig
    },
  ])

// Without the first nobody could subscribe, and without the second nobody from the waitlist, which only a person trying to would notice.
const missing = [
  'EXPO_PUBLIC_REVENUECAT_IOS_KEY',
  'EXPO_PUBLIC_APP_STORE_ID',
].filter((name) => !process.env[name])
if (
  process.env.EAS_BUILD_PROFILE === 'production' &&
  process.env.EAS_BUILD_PLATFORM === 'ios' &&
  missing.length > 0
)
  throw new Error(
    `Set ${missing.join(' and ')} on EAS first, as step 8i of backend/first_deploy.md says.`
  )

const PRODUCTION_API_URL = 'https://api.trainwise.dev'

const localServices = (): DevEnvInfo | undefined => {
  try {
    const root = join(__dirname, '..')
    return JSON.parse(
      execFileSync(
        join(root, 'node_modules/.bin/dev-env'),
        ['info', '--json'],
        { cwd: root, encoding: 'utf8' }
      )
    ) as DevEnvInfo
  } catch {
    return undefined
  }
}

/*
 * Where the app finds the API. EXPO_PUBLIC_API_URL wins; a build on EAS, which
 * sets EAS_BUILD, talks to the production API; in development it is this
 * checkout's local API, which dev-env keeps on the same port across restarts,
 * so nothing is copied by hand. It is read once, when the bundler starts, as
 * is the fake RevenueCat a development build buys from.
 */
const addresses = (): Record<string, string | undefined> => {
  const local = process.env.EAS_BUILD === 'true' ? undefined : localServices()
  return {
    apiUrl:
      process.env.EXPO_PUBLIC_API_URL ??
      (process.env.EAS_BUILD === 'true'
        ? PRODUCTION_API_URL
        : local && localApiUrl(local)),
    revenueCatUrl: local && localRevenueCatUrl(local),
  }
}

/*
 * Inter, built into the app rather than loaded at start, so the first frame
 * already draws in it. Every weight joins one family named Inter, which
 * `--font-sans` in @repo/brand's quiet.css names: iOS reads the family from the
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

const config = (): ExpoConfig => ({
  name: 'TrainWise',
  slug: 'trainwise',
  scheme: 'trainwise',
  version: '0.0.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  // Rendered from @repo/brand's logo SVGs by scripts/icons.mjs; run `pnpm icons` after changing them.
  icon: './assets/icon.png',
  ios: {
    bundleIdentifier: BUNDLE_ID,
    supportsTablet: false,
    icon: {
      light: './assets/icon.png',
      dark: './assets/icon-dark.png',
      tinted: './assets/icon-tinted.png',
    },
  },
  android: {
    package: BUNDLE_ID,
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      monochromeImage: './assets/adaptive-icon-monochrome.png',
      backgroundColor: '#1d4ed8',
    },
  },
  plugins: [
    'expo-router',
    // The page colours are --color-background in @repo/brand's quiet.css.
    [
      'expo-splash-screen',
      {
        image: './assets/splash.png',
        imageWidth: 200,
        backgroundColor: '#ffffff',
        dark: { image: './assets/splash-dark.png', backgroundColor: '#0f0f11' },
      },
    ],
    'expo-secure-store',
    'expo-sharing',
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
    '@clerk/expo-native-components',
    '@react-native-community/datetimepicker',
    // Local Notifications only: remote push needs an Apple Developer team, which there is not yet.
    [
      'expo-notifications',
      {
        enableRemoteNotifications: false,
        icon: './assets/adaptive-icon-monochrome.png',
        color: '#1d4ed8',
      },
    ],
    // Lets the system wake the app to update while it is closed, when it chooses.
    'expo-background-task',
    // Reads sleep, resting heart rate and HRV only.
    // Waking the app for new ones needs an entitlement a free Apple ID's Personal Team may not sign, so only a paid team's build asks for it.
    [
      '@kingstinct/react-native-healthkit',
      {
        NSHealthShareUsageDescription:
          'TrainWise reads your sleep, resting heart rate and heart-rate variability to see how well you recovered each night, so it can say each morning whether to train as planned or ease off. It never writes to Apple Health.',
        NSHealthUpdateUsageDescription: false,
        background: process.env.EXPO_PUBLIC_HEALTH_BACKGROUND_DELIVERY === '1',
      },
    ],
    // The Today widget, on the home screen and the Lock Screen; the app writes its timeline into an App Group the widget reads.
    [
      'expo-widgets',
      {
        groupIdentifier: `group.${BUNDLE_ID}`,
        widgets: [
          {
            name: 'TodayWidget',
            displayName: 'Today',
            description: "Today's workout at a glance.",
            ios: {
              supportedFamilies: [
                'systemSmall',
                'systemMedium',
                'accessoryRectangular',
              ],
              initialLayout: './src/widgets/today-widget.tsx',
            },
          },
        ],
      },
    ],
    // Uploads source maps only with SENTRY_AUTH_TOKEN, which only EAS has, so a local Release build still succeeds.
    [
      '@sentry/react-native/expo',
      {
        organization: process.env.SENTRY_ORG,
        project: process.env.SENTRY_PROJECT,
        disableAutoUpload: !process.env.SENTRY_AUTH_TOKEN,
      },
    ],
  ],
  extra: addresses(),
  experiments: { reactCompiler: true, typedRoutes: true },
})

export default (): ExpoConfig =>
  withStoreKitConfiguration(withNodeFromPath(config()))
