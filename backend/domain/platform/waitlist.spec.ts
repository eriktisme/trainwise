import { describe, expect, it } from 'vitest'

import { joinWaitlist } from './waitlist'

const SETTINGS = {
  clerk: { apiUrl: 'https://clerk.test', secretKey: 'sk_test' },
  turnstile: { url: 'https://turnstile.test', secretKey: 'turnstile_secret' },
  brevo: { url: 'https://brevo.test', apiKey: 'brevo_key', listId: '7' },
}

const REQUEST = {
  email: ' Runner@Example.com ',
  token: 'token',
  ip: '203.0.113.7',
  seasonLog: false,
}

const outside = (
  answers: { turnstile?: Response; clerk?: Response; brevo?: Response } = {}
) => {
  const sent: { url: string; body: unknown }[] = []
  const kept: string[] = []
  const fetcher: typeof fetch = async (input, init) => {
    const address = new URL(input instanceof Request ? input.url : input)
    const url = address.href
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
    if (address.host === 'turnstile.test')
      return answers.turnstile ?? Response.json({ success: true })
    if (address.host === 'brevo.test')
      return answers.brevo ?? Response.json({ id: 1 }, { status: 201 })
    return answers.clerk ?? Response.json({ id: 'wle_1' })
  }
  const subscribe = async (email: string) => {
    kept.push(email)
  }
  return { sent, kept, fetcher, subscribe }
}

describe('joining the waitlist', () => {
  it('adds a good address to Clerk, lowercased, once Turnstile has checked the token and IP', async () => {
    const world = outside()
    const { sent } = world

    expect(await joinWaitlist(REQUEST, SETTINGS, world)).toBe('joined')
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
    expect(world.kept).toEqual([])
  })

  it('refuses an address that is not a full email or is too long, asking no one', async () => {
    const world = outside()
    const { sent } = world

    for (const email of ['runner@gmail', `${'a'.repeat(300)}@example.com`])
      expect(await joinWaitlist({ ...REQUEST, email }, SETTINGS, world)).toBe(
        'invalid'
      )
    expect(sent).toEqual([])
  })

  it('never reaches Clerk when Turnstile says no person sent it', async () => {
    const world = outside({
      turnstile: Response.json({
        success: false,
        'error-codes': ['invalid-input-response'],
      }),
    })

    expect(await joinWaitlist(REQUEST, SETTINGS, world)).toBe('unverified')
    expect(await joinWaitlist({ ...REQUEST, token: '' }, SETTINGS, world)).toBe(
      'unverified'
    )
    expect(world.sent.map(({ url }) => url)).toEqual([
      'https://turnstile.test/turnstile/v0/siteverify',
    ])
  })

  it('fails when Turnstile or Clerk is failing, rather than letting the address through or claiming it joined', async () => {
    expect(
      await joinWaitlist(
        REQUEST,
        SETTINGS,
        outside({ turnstile: new Response(null, { status: 503 }) })
      )
    ).toBe('failed')
    expect(
      await joinWaitlist(
        REQUEST,
        SETTINGS,
        outside({ clerk: new Response(null, { status: 503 }) })
      )
    ).toBe('failed')
  })
})

describe('asking for the season log', () => {
  it('keeps the address in our database, then adds it to the season log list at Brevo, only once Clerk has it', async () => {
    const world = outside()

    expect(
      await joinWaitlist({ ...REQUEST, seasonLog: true }, SETTINGS, world)
    ).toBe('joined')
    expect(world.kept).toEqual(['runner@example.com'])
    expect(world.sent.slice(1)).toEqual([
      {
        url: 'https://clerk.test/v1/waitlist_entries',
        body: { email_address: 'runner@example.com', notify: false },
      },
      {
        url: 'https://brevo.test/v3/contacts',
        body: {
          email: 'runner@example.com',
          listIds: [7],
          updateEnabled: true,
          emailBlacklisted: false,
        },
      },
    ])
  })

  it('fails, so the visitor tries again, when Brevo or our database is failing or Brevo is not set up', async () => {
    const opted = { ...REQUEST, seasonLog: true }
    const brevoDown = outside({ brevo: new Response(null, { status: 503 }) })
    expect(await joinWaitlist(opted, SETTINGS, brevoDown)).toBe('failed')

    const databaseDown = outside()
    const refused = {
      ...databaseDown,
      subscribe: () => Promise.reject(new Error('Postgres is down.')),
    }
    expect(await joinWaitlist(opted, SETTINGS, refused)).toBe('failed')
    expect(databaseDown.sent.map(({ url }) => url)).not.toContain(
      'https://brevo.test/v3/contacts'
    )

    const unset = outside()
    expect(
      await joinWaitlist(
        opted,
        { ...SETTINGS, brevo: { ...SETTINGS.brevo, apiKey: '' } },
        unset
      )
    ).toBe('failed')
    expect(
      await joinWaitlist(
        REQUEST,
        { ...SETTINGS, brevo: { url: '', apiKey: '', listId: '' } },
        unset
      )
    ).toBe('joined')
  })
})
