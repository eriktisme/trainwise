import { Athlete } from '@repo/contracts'
import * as Sentry from '@sentry/react-native'
import Constants from 'expo-constants'
import Storage from 'expo-sqlite/kv-store'
import PostHog from 'posthog-react-native'

import { callApi } from '@/api/client'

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
}

export type ProductEvent = keyof ProductEvents

const key = process.env.EXPO_PUBLIC_POSTHOG_KEY

/** PostHog EU Cloud, or nothing at all without a key, as in a local build. */
export const posthog: PostHog | undefined =
  key === undefined || key === ''
    ? undefined
    : new PostHog(key, {
        host: 'https://eu.i.posthog.com',
        // Nothing is sent until a real Athlete is known; a Synthetic Athlete sends nothing.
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

interface Session {
  readonly userId: string
  /** Whether this person's events go to PostHog; asked again while unknown, such as with no signal. */
  sending: () => Promise<boolean>
}

let session: Session | undefined
let signedInNow: string | undefined

const sessionFor = (client: PostHog, userId: string): Session => {
  let asked: Promise<boolean> | undefined
  const ask = async (): Promise<boolean> => {
    const known = await knownAthlete(userId)
    if (known === undefined) asked = undefined
    if (known !== 'real') return false
    await client.optIn()
    client.identify(userId)
    return true
  }
  return {
    userId,
    sending: () => {
      asked ??= ask()
      return asked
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

/** Tells PostHog which screen opened, by its route pattern alone, once for each screen opened. */
export const tellScreen = (screen: string): void => {
  if (screen === screenShown) return
  screenShown = screen
  sendWhenReal((client) => client.screen(screen))
}

/** Whether PostHog has this person's events, which waits until it knows whether they are real. */
export const sendsEvents = (): Promise<boolean> =>
  session?.sending() ?? Promise.resolve(false)

/** Starts sending this person's events, once their Athlete is known to be real. */
export const beginEvents = (userId: string): void => {
  if (posthog === undefined || session?.userId === userId) return
  session = sessionFor(posthog, userId)
  void session.sending()
  // The screen that opened before the person was known, such as Home at launch.
  const screen = screenShown
  if (screen !== undefined) sendWhenReal((client) => client.screen(screen))
  if (signedInNow === userId) {
    signedInNow = undefined
    tell('signed_in')
  }
}

/** Stops sending and forgets who was signed in, as signing out and deleting the account do. */
export const endEvents = (): void => {
  session = undefined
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
