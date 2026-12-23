import { describe, expect, it } from 'vitest'

import { checkSession } from './session'
import { localClerk } from '@/tests/clerk'

const clerk = await localClerk()
const keys = { jwtKey: clerk.jwtKey, issuer: clerk.issuer }

describe('checkSession', () => {
  it('accepts a current token Clerk signed, as its user', async () => {
    const token = await clerk.sessionToken('user_1')

    expect(await checkSession(`Bearer ${token}`, keys)).toEqual({
      ok: true,
      session: { userId: 'user_1', sessionId: 'sess_user_1' },
    })
  })

  it('refuses a request without a token', async () => {
    expect(await checkSession(undefined, keys)).toEqual({
      ok: false,
      reason: 'missing',
    })
  })

  it('refuses an expired token', async () => {
    const token = await clerk.sessionToken('user_1', { expiresIn: -60 })

    expect(await checkSession(`Bearer ${token}`, keys)).toEqual({
      ok: false,
      reason: 'invalid',
    })
  })

  it('refuses a token signed with another key', async () => {
    const other = await localClerk()
    const token = await other.sessionToken('user_1')

    expect(await checkSession(`Bearer ${token}`, keys)).toEqual({
      ok: false,
      reason: 'invalid',
    })
  })

  it('refuses a token from another Clerk instance', async () => {
    const token = await clerk.sessionToken('user_1', {
      issuer: 'https://someone-else.clerk.accounts.dev',
    })

    expect(await checkSession(`Bearer ${token}`, keys)).toEqual({
      ok: false,
      reason: 'invalid',
    })
  })
})
