import { FAKE_CLIENT } from './app'
import { FAKE_HEARTBEATS } from './better-stack'
import {
  FAKE_BREVO_DOI_TEMPLATE,
  FAKE_BREVO_KEY,
  FAKE_BREVO_LIST,
} from './brevo'
import { FAKE_GATEWAY_TOKEN } from './claude'
import { FAKE_CLERK_SECRET } from './clerk'
import { FAKE_HEVY_CLIENT } from './hevy'
import { TURNSTILE_PASSING_SECRET } from './turnstile'
import {
  FAKE_POSTHOG_KEY,
  FAKE_POSTHOG_PROJECT,
  FAKE_POSTHOG_PROJECT_KEY,
} from './posthog'

// backend/.env also holds the deploy's real client, so only INTERVALS=real outside a test reaches the real Intervals.icu.
export const localIntervalsBindings = async (
  settings: Readonly<Record<string, string>>,
  env: Readonly<Record<string, string | undefined>>,
  fakeUrl: () => Promise<string>
): Promise<Record<string, string>> => {
  const isTest = Object.keys(settings).length > 0
  if (!isTest && env.INTERVALS === 'real')
    return {
      INTERVALS_URL: 'https://intervals.icu',
      INTERVALS_CLIENT_ID: env.INTERVALS_CLIENT_ID ?? '',
      INTERVALS_CLIENT_SECRET: env.INTERVALS_CLIENT_SECRET ?? '',
    }
  return {
    INTERVALS_URL: settings.intervalsUrl ?? (await fakeUrl()),
    INTERVALS_CLIENT_ID: FAKE_CLIENT.clientId,
    INTERVALS_CLIENT_SECRET: FAKE_CLIENT.clientSecret,
  }
}

/** The webhook secret locally and in every test, which the fake Intervals.icu sends; deployed, the owner sets a long random one. */
export const LOCAL_WEBHOOK_SECRET = 'local-only-intervals-webhook-secret'

/** Clerk's webhook signing secret locally and in every test, shaped like Svix's; deployed, Clerk makes it. */
export const LOCAL_CLERK_WEBHOOK_SECRET = `whsec_${btoa('local-only-clerk-webhook-secret')}`

// Like Intervals.icu: backend/.env may hold a deploy's Clerk secret, so only CLERK=real outside a test reaches the real Clerk.
export const localClerkBindings = async (
  settings: Readonly<Record<string, string>>,
  env: Readonly<Record<string, string | undefined>>,
  fakeUrl: () => Promise<string>
): Promise<Record<string, string>> => {
  const isTest = Object.keys(settings).length > 0
  if (!isTest && env.CLERK === 'real')
    return {
      CLERK_API_URL: 'https://api.clerk.com',
      CLERK_SECRET_KEY: env.CLERK_SECRET_KEY ?? '',
    }
  return { CLERK_API_URL: await fakeUrl(), CLERK_SECRET_KEY: FAKE_CLERK_SECRET }
}

export const localTurnstileBindings = async (
  fakeUrl: () => Promise<string>
): Promise<Record<string, string>> => ({
  TURNSTILE_URL: await fakeUrl(),
  TURNSTILE_SECRET_KEY: TURNSTILE_PASSING_SECRET,
})

/** The bearer token the season log's Brevo webhook carries locally and in every test; deployed, the owner sets a long random one. */
export const LOCAL_BREVO_WEBHOOK_SECRET = 'local-only-brevo-webhook-secret'

// Always the fake, like Turnstile: a local join must never add a real address to the list the season log is sent to.
export const localBrevoBindings = async (
  fakeUrl: () => Promise<string>
): Promise<Record<string, string>> => ({
  BREVO_URL: await fakeUrl(),
  BREVO_API_KEY: FAKE_BREVO_KEY,
  BREVO_LIST_ID: FAKE_BREVO_LIST,
  BREVO_DOI_TEMPLATE_ID: FAKE_BREVO_DOI_TEMPLATE,
  // Nothing follows it locally: the fake Brevo sends no email.
  SEASON_LOG_CONFIRMED_URL: 'https://trainwise.dev/season-log/confirmed',
  BREVO_WEBHOOK_SECRET: LOCAL_BREVO_WEBHOOK_SECRET,
})

// Like Intervals.icu: backend/.env may hold the deploy's Hevy client, so only HEVY=real outside a test reaches the real Hevy.
export const localHevyBindings = async (
  settings: Readonly<Record<string, string>>,
  env: Readonly<Record<string, string | undefined>>,
  fakeUrl: () => Promise<string>
): Promise<Record<string, string>> => {
  const isTest = Object.keys(settings).length > 0
  if (!isTest && env.HEVY === 'real')
    return {
      HEVY_URL: 'https://api.hevyapp.com',
      HEVY_AUTH_URL: 'https://hevy.com',
      HEVY_CLIENT_ID: env.HEVY_CLIENT_ID ?? '',
      HEVY_CLIENT_SECRET: env.HEVY_CLIENT_SECRET ?? '',
    }
  const url = settings.hevyUrl ?? (await fakeUrl())
  return {
    HEVY_URL: url,
    // Under its own path, since the fake Intervals.icu's OAuth pages sit at the root of the same Worker.
    HEVY_AUTH_URL: `${url}/hevy`,
    HEVY_CLIENT_ID: FAKE_HEVY_CLIENT.clientId,
    HEVY_CLIENT_SECRET: FAKE_HEVY_CLIENT.clientSecret,
  }
}

// Like Intervals.icu: only CLAUDE=real outside a test calls the model, through the developer's own AI Gateway, and spends on it.
export const localClaudeBindings = async (
  settings: Readonly<Record<string, string>>,
  env: Readonly<Record<string, string | undefined>>,
  fakeUrl: () => Promise<string>
): Promise<Record<string, string>> => {
  const isTest = Object.keys(settings).length > 0
  if (!isTest && env.CLAUDE === 'real')
    return {
      CLAUDE_URL: env.CLAUDE_URL ?? '',
      AI_GATEWAY_TOKEN: env.AI_GATEWAY_TOKEN ?? '',
    }
  return {
    CLAUDE_URL: `${await fakeUrl()}/anthropic`,
    AI_GATEWAY_TOKEN: FAKE_GATEWAY_TOKEN,
  }
}

/*
 * Every test reaches the fake PostHog. Outside a test, only POSTHOG=real
 * deletes a person from, and sends events to, the project backend/.env
 * names; otherwise there is no key, and the local jobs Worker skips both.
 */
export const localPostHogBindings = async (
  settings: Readonly<Record<string, string>>,
  env: Readonly<Record<string, string | undefined>>,
  fakeUrl: () => Promise<string>
): Promise<Record<string, string>> => {
  const isTest = Object.keys(settings).length > 0
  if (isTest)
    return {
      POSTHOG_API_URL: await fakeUrl(),
      POSTHOG_PROJECT_ID: FAKE_POSTHOG_PROJECT,
      POSTHOG_PERSONAL_API_KEY: FAKE_POSTHOG_KEY,
      POSTHOG_CAPTURE_URL: await fakeUrl(),
      POSTHOG_PROJECT_KEY: FAKE_POSTHOG_PROJECT_KEY,
    }
  if (env.POSTHOG === 'real')
    return {
      POSTHOG_API_URL: 'https://eu.posthog.com',
      POSTHOG_PROJECT_ID: env.POSTHOG_PROJECT_ID ?? '',
      POSTHOG_PERSONAL_API_KEY: env.POSTHOG_PERSONAL_API_KEY ?? '',
      POSTHOG_CAPTURE_URL: 'https://eu.i.posthog.com',
      POSTHOG_PROJECT_KEY: env.POSTHOG_PROJECT_KEY ?? '',
    }
  return {
    POSTHOG_API_URL: '',
    POSTHOG_PROJECT_ID: '',
    POSTHOG_PERSONAL_API_KEY: '',
    POSTHOG_CAPTURE_URL: '',
    POSTHOG_PROJECT_KEY: '',
  }
}

/*
 * A test's jobs Worker pings the fake Better Stack, so it can see which runs
 * completed. Elsewhere, or with the fakes left out, wrangler.json's empty addresses stand, and nothing is pinged.
 */
export const localHeartbeatBindings = async (
  settings: Readonly<Record<string, string>>,
  fakeUrl: () => Promise<string>
): Promise<Record<string, string>> => {
  const url = Object.keys(settings).length === 0 ? '' : await fakeUrl()
  if (url === '') return {}
  return {
    HOURLY_HEARTBEAT_URL: `${url}/api/v1/heartbeat/${FAKE_HEARTBEATS.hourly}`,
    NIGHTLY_HEARTBEAT_URL: `${url}/api/v1/heartbeat/${FAKE_HEARTBEATS.nightly}`,
  }
}
