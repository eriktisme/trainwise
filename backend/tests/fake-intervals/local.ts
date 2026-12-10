import { FAKE_CLIENT } from './app'
import { FAKE_GATEWAY_TOKEN } from './claude'
import { FAKE_CLERK_SECRET } from './clerk'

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

/** The webhook Authorization value locally and in every test, which the fake Intervals.icu sends; deployed, the owner sets a long random one. */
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

// Like Intervals.icu: only HEVY=real outside a test reaches the real Hevy, which then needs the Athlete's own API key.
export const localHevyBindings = async (
  settings: Readonly<Record<string, string>>,
  env: Readonly<Record<string, string | undefined>>,
  fakeUrl: () => Promise<string>
): Promise<Record<string, string>> => {
  const isTest = Object.keys(settings).length > 0
  if (!isTest && env.HEVY === 'real')
    return { HEVY_URL: 'https://api.hevyapp.com' }
  return { HEVY_URL: settings.hevyUrl ?? (await fakeUrl()) }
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
