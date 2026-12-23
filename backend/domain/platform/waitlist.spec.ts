import { describe, expect, it } from 'vitest'

import { joinWaitlist } from './waitlist'

const unheard = () => undefined

const SETTINGS = {
  clerk: { apiUrl: 'https://clerk.test', secretKey: 'sk_test' },
  turnstile: { url: 'https://turnstile.test', secretKey: 'turnstile_secret' },
  brevo: {
    url: 'https://brevo.test',
    apiKey: 'brevo_key',
    listId: '7',
    doiTemplateId: '12',
    confirmedUrl: 'https://trainwise.dev/season-log/confirmed',
  },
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
  return { sent, fetcher }
}

describe('joining the waitlist', () => {
  it('adds a good address to Clerk, lowercased, once Turnstile has checked the token and IP', async () => {
    const world = outside()
    const { sent } = world

    expect(await joinWaitlist(REQUEST, SETTINGS, unheard, world.fetcher)).toBe(
      'joined'
    )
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
    const world = outside()
    const { sent } = world

    for (const email of ['runner@gmail', `${'a'.repeat(300)}@example.com`])
      expect(
        await joinWaitlist(
          { ...REQUEST, email },
          SETTINGS,
          unheard,
          world.fetcher
        )
      ).toBe('invalid')
    expect(sent).toEqual([])
  })

  it('never reaches Clerk when Turnstile says no person sent it', async () => {
    const world = outside({
      turnstile: Response.json({
        success: false,
        'error-codes': ['invalid-input-response'],
      }),
    })

    expect(await joinWaitlist(REQUEST, SETTINGS, unheard, world.fetcher)).toBe(
      'unverified'
    )
    expect(
      await joinWaitlist(
        { ...REQUEST, token: '' },
        SETTINGS,
        unheard,
        world.fetcher
      )
    ).toBe('unverified')
    expect(world.sent.map(({ url }) => url)).toEqual([
      'https://turnstile.test/turnstile/v0/siteverify',
    ])
  })

  it('fails when Turnstile or Clerk is failing, rather than letting the address through or claiming it joined', async () => {
    expect(
      await joinWaitlist(
        REQUEST,
        SETTINGS,
        unheard,
        outside({ turnstile: new Response(null, { status: 503 }) }).fetcher
      )
    ).toBe('failed')
    expect(
      await joinWaitlist(
        REQUEST,
        SETTINGS,
        unheard,
        outside({ clerk: new Response(null, { status: 503 }) }).fetcher
      )
    ).toBe('failed')
  })
})

describe('asking for the season log', () => {
  it('asks Brevo to send its double opt-in link for the season log list, only once Clerk has the address', async () => {
    const world = outside()

    expect(
      await joinWaitlist(
        { ...REQUEST, seasonLog: true },
        SETTINGS,
        unheard,
        world.fetcher
      )
    ).toBe('joined')
    expect(world.sent.slice(1)).toEqual([
      {
        url: 'https://clerk.test/v1/waitlist_entries',
        body: { email_address: 'runner@example.com', notify: false },
      },
      {
        url: 'https://brevo.test/v3/contacts/doubleOptinConfirmation',
        body: {
          email: 'runner@example.com',
          includeListIds: [7],
          templateId: 12,
          redirectionUrl: 'https://trainwise.dev/season-log/confirmed',
        },
      },
    ])
  })

  it('fails, so the visitor tries again, when Brevo is failing or not set up, while a join without it still works', async () => {
    const opted = { ...REQUEST, seasonLog: true }
    const brevoDown = outside({ brevo: new Response(null, { status: 503 }) })
    expect(
      await joinWaitlist(opted, SETTINGS, unheard, brevoDown.fetcher)
    ).toBe('failed')

    const unset = {
      ...SETTINGS,
      brevo: { ...SETTINGS.brevo, doiTemplateId: '' },
    }
    expect(await joinWaitlist(opted, unset, unheard, outside().fetcher)).toBe(
      'failed'
    )
    expect(await joinWaitlist(REQUEST, unset, unheard, outside().fetcher)).toBe(
      'joined'
    )
  })
})
