import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { JoinResult } from '../../waitlist/schema'

const binding = vi.hoisted(() => ({
  answer: 'joined' as JoinResult | Error,
  calls: [] as (string | boolean)[][],
}))

vi.mock('cloudflare:workers', () => ({
  env: {
    WAITLIST: {
      join: async (...args: (string | boolean)[]) => {
        binding.calls.push(args)
        if (binding.answer instanceof Error) throw binding.answer
        return binding.answer
      },
    },
  },
}))

const { POST } = await import('./route')

beforeEach(() => {
  binding.answer = 'joined'
  binding.calls = []
})

const TOKEN = 'XXXX.DUMMY.TOKEN.XXXX'

const join = (
  email: string,
  {
    accept = 'application/json',
    token = TOKEN,
    headers = {},
    seasonLog = false,
  }: {
    accept?: string
    token?: string
    headers?: Record<string, string>
    seasonLog?: boolean
  } = {}
) => {
  const body = new FormData()
  body.set('email', email)
  if (seasonLog) body.set('seasonLog', 'on')
  if (token !== '') body.set('cf-turnstile-response', token)
  return POST(
    new Request('https://trainwise.dev/waitlist', {
      method: 'POST',
      body,
      headers: {
        Accept: accept,
        'CF-Connecting-IP': '203.0.113.7',
        ...headers,
      },
    })
  )
}

describe('joining the waitlist', () => {
  it("hands the API a good address, lowercased, with the Turnstile token and the visitor's IP", async () => {
    const response = await join('  Runner@Example.com ')

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ result: 'joined' })
    expect(binding.calls).toEqual([
      ['runner@example.com', TOKEN, '203.0.113.7', false],
    ])
  })

  it('asks the API for the season log only when the box was ticked', async () => {
    const response = await join('runner@example.com', { seasonLog: true })

    expect(await response.json()).toEqual({ result: 'joined' })
    expect(binding.calls).toEqual([
      ['runner@example.com', TOKEN, '203.0.113.7', true],
    ])
  })

  it('refuses an address that is not a full email or is too long, without asking the API', async () => {
    for (const email of ['runner@gmail', `${'a'.repeat(300)}@example.com`]) {
      const response = await join(email)
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ result: 'invalid' })
    }
    expect(binding.calls).toEqual([])
  })

  it('says so when Turnstile finds no person, and says it could not reach TrainWise when the API fails', async () => {
    binding.answer = 'unverified'
    expect(await (await join('runner@example.com')).json()).toEqual({
      result: 'unverified',
    })

    binding.answer = new Error('The API is down.')
    const response = await join('runner@example.com')
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ result: 'failed' })
  })

  it('refuses a post from another site, or one too large to be an address, without asking the API', async () => {
    const crossSite = await join('runner@example.com', {
      headers: { Origin: 'https://evil.example' },
    })
    expect(crossSite.status).toBe(403)

    const huge = await join(`${'a'.repeat(5_000_000)}@example.com`)
    expect(huge.status).toBe(413)

    expect(binding.calls).toEqual([])
  })

  it('tells a browser without JavaScript, on the answer page, that joining needs it, keeping the address', async () => {
    const response = await join('runner@example.com', {
      accept: 'text/html',
      token: '',
    })

    expect(response.status).toBe(303)
    expect(response.headers.get('Location')).toBe(
      '/waitlist/answer?result=needs-javascript'
    )
    expect(response.headers.get('Set-Cookie')).toMatch(
      /^waitlist-email=runner%40example.com; Path=\/waitlist\/answer; .*HttpOnly.*; Secure$/
    )
    expect(binding.calls).toEqual([])
  })

  it('keeps the season log box ticked on the answer page, for a browser without JavaScript', async () => {
    const response = await join('runner@example.com', {
      accept: 'text/html',
      token: '',
      seasonLog: true,
    })

    expect(response.headers.get('Location')).toBe(
      '/waitlist/answer?result=needs-javascript&seasonLog=on'
    )
    expect(binding.calls).toEqual([])
  })
})
