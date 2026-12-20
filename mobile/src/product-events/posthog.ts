import { Athlete } from '@repo/contracts'
import * as Sentry from '@sentry/react-native'
import Constants from 'expo-constants'
import Storage from 'expo-sqlite/kv-store'
import PostHog from 'posthog-react-native'

import { callApi } from '@/api/client'

import { type Build, sendsProductEvents } from './gate'
import type { WidgetSize } from '@/widgets/installs'

import type { ScreenFrom } from './screens'

/**
 * Every product event the app sends, with the properties each carries.
 * A property is only ever one of a few fixed words, never a person's data,
 * such as a health value, a Coach message or a Workout. A new event is one
 * line here.
 */
export interface ProductEvents {
  readonly signed_in: undefined
  readonly connected_intervals: undefined
  readonly import_finished: undefined
  readonly season_plan_accepted: undefined
  readonly proposal_accepted: { readonly kind: 'plan' | 'threshold' }
  readonly proposal_declined: { readonly kind: 'plan' | 'threshold' }
  readonly coach_asked: undefined
  readonly opened_on_workout_day: undefined
  readonly widget_installed: { readonly sizes: WidgetSize[] }
}

export type ProductEvent = keyof ProductEvents

const key = process.env.EXPO_PUBLIC_POSTHOG_KEY

/** PostHog EU Cloud, or nothing at all without a key, as in a local build. */
export const posthog: PostHog | undefined =
  key === undefined || key === ''
    ? undefined
    : new PostHog(key, {
        host: 'https://eu.i.posthog.com',
        // Nothing is sent until the gate in ./gate.ts lets it; a Synthetic Athlete sends nothing.
        defaultOptIn: false,
        personProfiles: 'identified_only',
        captureAppLifecycleEvents: false,
        // Where a person trains says too much about them.
        disableGeoip: true,
        // Kept in the phone's key-value store, so the queue and the last flags outlive a restart.
        customStorage: {
          getItem: (item) => Storage.getItem(item),
          setItem: (item, value) => Storage.setItem(item, value),
          removeItem: (item) => Storage.removeItem(item),
        },
        customAppProperties: (properties) => ({
          ...properties,
          $app_version: Constants.expoConfig?.version ?? null,
        }),
      })

// Remembered while the person stays signed in, so a launch with no signal still knows them.
const KNOWN = 'product events athlete'

type Known = 'real' | 'synthetic'

const knownAthlete = async (userId: string): Promise<Known | undefined> => {
  const kept = Storage.getItemSync(KNOWN)
  if (kept === `${userId} real`) return 'real'
  if (kept === `${userId} synthetic`) return 'synthetic'
  const me = await callApi('/v1/me', Athlete)
  if (!me.ok) return undefined
  const known = me.data.synthetic ? 'synthetic' : 'real'
  Storage.setItemSync(KNOWN, `${userId} ${known}`)
  return known
}

const BUILD: Build = __DEV__ ? 'development' : 'release'

/** The Athlete's answer to learning how they use the app: their latest on this phone, and the one TrainWise confirmed. */
export interface AppUse {
  readonly allowed: boolean
  readonly confirmed: boolean
}

interface Session {
  readonly userId: string
  /** Whether this person's events go to PostHog now; asked again while unknown, such as with no signal. */
  sending: () => Promise<boolean>
}

let session: Session | undefined
let signedInNow: string | undefined
let inCrashReports: string | undefined

// Crash reports go whatever the answer, but carry the user ID only on the one product events wait for.
const nameInCrashReports = (userId: string | undefined): void => {
  if (userId === inCrashReports) return
  inCrashReports = userId
  Sentry.setUser(userId === undefined ? null : { id: userId })
}

const sessionFor = (
  client: PostHog,
  userId: string,
  appUse: () => AppUse
): Session => {
  let known: Promise<Known | undefined> | undefined
  const real = async (): Promise<boolean> => {
    known ??= knownAthlete(userId)
    const athlete = await known
    if (athlete === undefined) known = undefined
    return athlete === 'real'
  }
  // Ties the flags PostHog answers to the person; while opted out, identifying sends no event.
  client.identify(userId)
  return {
    userId,
    sending: async () => {
      const sends = sendsProductEvents({ ...appUse(), real: await real() })
      if (session?.userId === userId)
        nameInCrashReports(sends ? userId : undefined)
      if (sends === client.optedOut) {
        if (sends) {
          await client.optIn()
          await client.register({ build: BUILD })
        } else await client.optOut()
      }
      return sends
    },
  }
}

const sendWhenReal = (send: (client: PostHog) => unknown): void => {
  const current = session
  if (posthog === undefined || current === undefined) return
  void current
    .sending()
    .then((sending) => {
      if (sending && session === current) return send(posthog)
      return undefined
    })
    .catch((error: unknown) => Sentry.captureException(error))
}

/** Tells PostHog what the Athlete did, once it knows they are real; with no key, nothing. */
export const tell = <E extends ProductEvent>(
  event: E,
  ...properties: ProductEvents[E] extends undefined ? [] : [ProductEvents[E]]
): void => sendWhenReal((client) => client.capture(event, properties[0]))

let screenShown: string | undefined
let shownFrom: ScreenFrom | undefined

const sendScreen = (client: PostHog, screen: string, from?: ScreenFrom) =>
  client.screen(screen, from === undefined ? undefined : { from })

/** Tells PostHog which screen opened, by its route pattern and how it was reached, once for each screen opened. */
export const tellScreen = (screen: string, from?: ScreenFrom): void => {
  if (screen === screenShown) return
  screenShown = screen
  shownFrom = from
  sendWhenReal((client) => sendScreen(client, screen, from))
}

/** Whether PostHog has this person's events, which waits until it knows whether they are real; asking also stops them at once after Don't allow. */
export const sendsEvents = (): Promise<boolean> =>
  session?.sending() ?? Promise.resolve(false)

/** Starts sending this person's events, once their Athlete is known to be real and they allowed it. */
export const beginEvents = (userId: string, appUse: () => AppUse): void => {
  if (posthog === undefined || session?.userId === userId) return
  session = sessionFor(posthog, userId, appUse)
  void session.sending()
  // The screen that opened before the person was known, such as Home at launch.
  const screen = screenShown
  const from = shownFrom
  if (screen !== undefined)
    sendWhenReal((client) => sendScreen(client, screen, from))
  if (signedInNow === userId) {
    signedInNow = undefined
    tell('signed_in')
  }
}

/** Stops sending and forgets who was signed in, as signing out and deleting the account do. */
export const endEvents = (): void => {
  session = undefined
  nameInCrashReports(undefined)
  Storage.removeItemSync(KNOWN)
  if (posthog === undefined) return
  // What was already told goes now, before the account's erasure asks PostHog to delete the person.
  posthog.flush().catch((error: unknown) => Sentry.captureException(error))
  void posthog.optOut()
  posthog.reset()
}

/** Notes that someone has just signed in, rather than opened the app still signed in. */
export const noteSignedIn = (userId: string): void => {
  if (session?.userId === userId) tell('signed_in')
  else signedInNow = userId
}
