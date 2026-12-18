import { describe, expect, it } from 'vitest'

import { joinWaitlist } from './waitlist'

const SETTINGS = {
  clerk: { apiUrl: 'https://clerk.test', secretKey: 'sk_test' },
  turnstile: { url: 'https://turnstile.test', secretKey: 'turnstile_secret' },
}

const REQUEST = {
  email: ' Runner@Example.com ',
  token: 'token',
  ip: '203.0.113.7',
}

const outside = (answers: { turnstile?: Response; clerk?: Response }) => {
  const sent: { url: string; body: unknown }[] = []
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input).href
    const body = init?.body
    sent.push({
      url,
      body:
        body instanceof FormData
          ? Object.fromEntries(body)
          : typeof body === 'string'
            ? JSON.parse(body)
            : body,
    })
    if (url.startsWith('https://turnstile.test'))
      return answers.turnstile ?? Response.json({ success: true })
    return answers.clerk ?? Response.json({ id: 'wle_1' })
  }
  return { sent, fetcher }
}

describe('joining the waitlist', () => {
  it('adds a good address to Clerk, lowercased, once Turnstile has checked the token and IP', async () => {
    const { sent, fetcher } = outside({})

    expect(await joinWaitlist(REQUEST, SETTINGS, fetcher)).toBe('joined')
    expect(sent).toEqual([
      {
        url: 'https://turnstile.test/turnstile/v0/siteverify',
        body: {
          secret: 'turnstile_secret',
          response: 'token',
          remoteip: '203.0.113.7',
        },
      },
      {
        url: 'https://clerk.test/v1/waitlist_entries',
        body: { email_address: 'runner@example.com', notify: false },
      },
    ])
  })

  it('refuses an address that is not a full email or is too long, asking no one', async () => {
    const { sent, fetcher } = outside({})

    for (const email of ['runner@gmail', `${'a'.repeat(300)}@example.com`])
      expect(await joinWaitlist({ ...REQUEST, email }, SETTINGS, fetcher)).toBe(
        'invalid'
      )
    expect(sent).toEqual([])
  })

  it('never reaches Clerk when Turnstile says no person sent it', async () => {
    const { sent, fetcher } = outside({
      turnstile: Response.json({
        success: false,
        'error-codes': ['invalid-input-response'],
      }),
    })

    expect(await joinWaitlist(REQUEST, SETTINGS, fetcher)).toBe('unverified')
    expect(
      await joinWaitlist({ ...REQUEST, token: '' }, SETTINGS, fetcher)
    ).toBe('unverified')
    expect(sent.map(({ url }) => url)).toEqual([
      'https://turnstile.test/turnstile/v0/siteverify',
    ])
  })

  it('fails when Turnstile or Clerk is failing, rather than letting the address through or claiming it joined', async () => {
    expect(
      await joinWaitlist(
        REQUEST,
        SETTINGS,
        outside({ turnstile: new Response(null, { status: 503 }) }).fetcher
      )
    ).toBe('failed')
    expect(
      await joinWaitlist(
        REQUEST,
        SETTINGS,
        outside({ clerk: new Response(null, { status: 503 }) }).fetcher
      )
    ).toBe('failed')
  })
})
