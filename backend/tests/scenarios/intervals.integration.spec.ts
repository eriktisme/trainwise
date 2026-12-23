import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import {
  IntervalsAuthorization,
  IntervalsConnection,
  IntervalsRefusal,
} from '@repo/contracts'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { approveAt } from '@/tests/intervals'

const clerk = await localClerk()
let environment: TestEnvironment
let api: string
let intervals: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  await migratedDatabase(environment)
  api = environment.services.api?.url ?? ''
  intervals = environment.services.intervals?.url ?? ''
})

// Follows no redirect, as the phone's browser hands each one to whoever registered the address.
const manual = (input: string) => fetch(input, { redirect: 'manual' })

const as = async (userId: string, path: string, init: RequestInit = {}) =>
  fetch(`${api}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${await clerk.sessionToken(userId)}`,
      'Content-Type': 'application/json',
    },
  })

// From Connect to the link back into the app, as a phone takes it.
const approveAs = async (userId: string): Promise<URLSearchParams> => {
  const started = await as(userId, '/v1/providers/intervals/authorize', {
    method: 'POST',
  })
  const { authorizeUrl } = IntervalsAuthorization.parse(await started.json())
  const backAtApi = await approveAt(authorizeUrl, manual)
  const intoApp = (await manual(backAtApi.toString())).headers.get('Location')
  return new URL(intoApp ?? '').searchParams
}

const tokens = async () =>
  (await (await fetch(`${intervals}/_fake/tokens`)).json()) as {
    issued: string[]
    revoked: string[]
  }

describe('connecting Intervals.icu through the API', () => {
  it('connects, shows it, and disconnects, revoking the token, which the app never sees', async () => {
    const back = await approveAs('user_connecting')

    const connected = await as('user_connecting', '/v1/providers/intervals', {
      method: 'PUT',
      body: JSON.stringify({
        code: back.get('code'),
        state: back.get('state'),
      }),
    })
    const connectedBody = await connected.text()
    const status = await as('user_connecting', '/v1/providers/intervals')
    const statusBody = await status.text()
    const disconnected = await as(
      'user_connecting',
      '/v1/providers/intervals',
      {
        method: 'DELETE',
      }
    )
    const after = await as('user_connecting', '/v1/providers/intervals')

    const { issued, revoked } = await tokens()
    expect(issued).toHaveLength(1)
    expect(connected.status).toBe(200)
    expect(IntervalsConnection.parse(JSON.parse(statusBody)).status).toBe(
      'connected'
    )
    expect(connectedBody + statusBody).not.toContain(issued[0])
    expect(IntervalsConnection.parse(await disconnected.json())).toEqual({
      status: 'not connected',
    })
    expect(revoked).toEqual(issued)
    expect(IntervalsConnection.parse(await after.json())).toEqual({
      status: 'not connected',
    })
  })

  it('refuses an approval another User started, and a request without a session', async () => {
    const before = (await tokens()).issued
    const back = await approveAs('user_who_started')
    const body = JSON.stringify({
      code: back.get('code'),
      state: back.get('state'),
    })

    const someoneElse = await as(
      'user_someone_else',
      '/v1/providers/intervals',
      {
        method: 'PUT',
        body,
      }
    )
    const signedOut = await fetch(`${api}/v1/providers/intervals`, {
      method: 'PUT',
      body,
    })

    expect(someoneElse.status).toBe(409)
    expect(IntervalsRefusal.parse(await someoneElse.json())).toEqual({
      error: 'expired',
    })
    expect(signedOut.status).toBe(401)
    expect((await tokens()).issued).toEqual(before)
  })
})
