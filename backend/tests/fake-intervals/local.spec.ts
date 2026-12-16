import { describe, expect, it } from 'vitest'

import { localIntervalsBindings, localPostHogBindings } from './local'

const DEPLOY_CREDENTIALS = {
  INTERVALS_CLIENT_ID: 'real-client',
  INTERVALS_CLIENT_SECRET: 'real-secret',
}
const fakeUrl = async () => 'http://127.0.0.1:20001'

describe('a local API', () => {
  it('uses the fake Intervals.icu when backend/.env holds the deploy credentials but no opt-in', async () => {
    const bindings = await localIntervalsBindings(
      {},
      DEPLOY_CREDENTIALS,
      fakeUrl
    )

    expect(bindings.INTERVALS_URL).toBe('http://127.0.0.1:20001')
    expect(bindings.INTERVALS_CLIENT_ID).not.toBe('real-client')
  })

  it('uses the real Intervals.icu once the developer opts in', async () => {
    const bindings = await localIntervalsBindings(
      {},
      { ...DEPLOY_CREDENTIALS, INTERVALS: 'real' },
      fakeUrl
    )

    expect(bindings).toEqual({
      INTERVALS_URL: 'https://intervals.icu',
      ...DEPLOY_CREDENTIALS,
    })
  })

  it('never uses the real Intervals.icu in a test environment, even opted in', async () => {
    const bindings = await localIntervalsBindings(
      { intervals: 'fake' },
      { ...DEPLOY_CREDENTIALS, INTERVALS: 'real' },
      fakeUrl
    )

    expect(bindings.INTERVALS_URL).toBe('http://127.0.0.1:20001')
    expect(bindings.INTERVALS_CLIENT_ID).not.toBe('real-client')
  })
})

describe('erasing and sending events locally', () => {
  const DEPLOY_POSTHOG = {
    POSTHOG_PROJECT_ID: '12345',
    POSTHOG_PERSONAL_API_KEY: 'phx_real',
    POSTHOG_PROJECT_KEY: 'phc_real',
  }

  it('reaches no PostHog unless the developer opts in, even with the deploy key in backend/.env', async () => {
    const bindings = await localPostHogBindings({}, DEPLOY_POSTHOG, fakeUrl)

    expect(bindings.POSTHOG_PERSONAL_API_KEY).toBe('')
    expect(bindings.POSTHOG_PROJECT_KEY).toBe('')
  })

  it('reaches the fake PostHog in a test environment, even opted in', async () => {
    const bindings = await localPostHogBindings(
      { intervals: 'fake' },
      { ...DEPLOY_POSTHOG, POSTHOG: 'real' },
      fakeUrl
    )

    expect(bindings.POSTHOG_API_URL).toBe('http://127.0.0.1:20001')
    expect(bindings.POSTHOG_PERSONAL_API_KEY).not.toBe('phx_real')
    expect(bindings.POSTHOG_CAPTURE_URL).toBe('http://127.0.0.1:20001')
    expect(bindings.POSTHOG_PROJECT_KEY).not.toBe('phc_real')
  })
})
