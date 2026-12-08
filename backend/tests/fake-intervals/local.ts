import { FAKE_CLIENT } from './app'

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
