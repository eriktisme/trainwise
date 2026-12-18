import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { POST } from './route'

// A stand-in for Clerk's Backend API on a real port, answering with `status`.
let clerk: Server
let status = 200
let received: string[] = []

beforeAll(async () => {
  clerk = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk: Buffer) => (body += chunk.toString()))
    request.on('end', () => {
      received.push(body)
      response.writeHead(status, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ id: 'wle_1', object: 'waitlist_entry' }))
    })
  })
  await new Promise<void>((resolve) => clerk.listen(0, '127.0.0.1', resolve))
  const { port } = clerk.address() as AddressInfo
  process.env.CLERK_API_URL = `http://127.0.0.1:${port}`
  process.env.CLERK_SECRET_KEY = 'sk_test_spec'
})

afterAll(() => clerk.close())

beforeEach(() => {
  status = 200
  received = []
})

const join = (email: string, accept = 'application/json') => {
  const body = new FormData()
  body.set('email', email)
  return POST(
    new Request('https://trainwise.dev/waitlist', {
      method: 'POST',
      body,
      headers: { Accept: accept },
    })
  )
}

describe('joining the waitlist', () => {
  it('adds a good address to Clerk and says so', async () => {
    const response = await join('  runner@example.com ')

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ result: 'joined' })
    expect(received.map((body) => JSON.parse(body))).toEqual([
      { email_address: 'runner@example.com', notify: false },
    ])
  })

  it('sends Clerk one address however it was capitalised, so one person joins once', async () => {
    await join('Runner@Example.com')
    await join('runner@example.COM')

    expect(received.map((body) => JSON.parse(body).email_address)).toEqual([
      'runner@example.com',
      'runner@example.com',
    ])
  })

  it('refuses an address that is not a full email, without asking Clerk', async () => {
    const response = await join('runner@gmail')

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ result: 'invalid' })
    expect(received).toEqual([])
  })

  it('says it could not reach TrainWise when Clerk fails', async () => {
    status = 503

    const response = await join('runner@example.com')

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ result: 'failed' })
  })

  it("sends a browser without JavaScript to the answer's own page, with the address it sent", async () => {
    const response = await join('runner@gmail', 'text/html')

    expect(response.status).toBe(303)
    expect(response.headers.get('Location')).toBe(
      '/waitlist/answer?result=invalid'
    )
    expect(response.headers.get('Set-Cookie')).toMatch(
      /^waitlist-email=runner%40gmail; Path=\/waitlist\/answer; .*HttpOnly.*; Secure$/
    )
  })
})
