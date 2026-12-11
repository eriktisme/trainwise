import { describe, expect, it } from 'vitest'

import { FAKE_CLIENT, fakeIntervals } from './app'

const VERIFIER = 'a-verifier-long-enough-for-pkce-0123456789-abcdefgh'
const REDIRECT_URI = 'http://localhost/callback'

const challenge = async () =>
  btoa(
    String.fromCharCode(
      ...new Uint8Array(
        await crypto.subtle.digest(
          'SHA-256',
          new TextEncoder().encode(VERIFIER)
        )
      )
    )
  )
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')

const connect = async (fake: ReturnType<typeof fakeIntervals>) => {
  const approval = await fake.request(
    `/oauth/decide?${new URLSearchParams({
      client_id: FAKE_CLIENT.clientId,
      redirect_uri: REDIRECT_URI,
      state: 'state',
      scope: 'ACTIVITY:READ',
      code_challenge: await challenge(),
      code_challenge_method: 'S256',
      approve: 'true',
    }).toString()}`
  )
  const code =
    new URL(approval.headers.get('Location') ?? '').searchParams.get('code') ??
    ''
  const response = await fake.request('/api/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: FAKE_CLIENT.clientId,
      client_secret: FAKE_CLIENT.clientSecret,
      code,
      code_verifier: VERIFIER,
      redirect_uri: REDIRECT_URI,
    }),
  })
  return ((await response.json()) as { access_token: string }).access_token
}

const athleteWith = (fake: ReturnType<typeof fakeIntervals>, token: string) =>
  fake.request('/api/v1/athlete/0', {
    headers: { Authorization: `Bearer ${token}` },
  })

describe('the fake Intervals.icu', () => {
  it('still reads the account a token was handed out for after a restart', async () => {
    const before = fakeIntervals()
    await before.request('/_fake/athlete', {
      method: 'POST',
      body: JSON.stringify({ id: 'i200002' }),
    })
    const token = await connect(before)

    const response = await athleteWith(fakeIntervals(), token)

    expect(response.status).toBe(200)
    expect(((await response.json()) as { id: string }).id).toBe('i200002')
  })

  it('refuses a token it never handed out', async () => {
    const response = await athleteWith(fakeIntervals(), 'fake-token-unknown')

    expect(response.status).toBe(401)
  })
})
