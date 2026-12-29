import { createHmac } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { isFromRevenueCat, revenueCatEventOf } from './revenuecat-webhook'

const SECRET = 'signing-secret'
const NOW = new Date('2027-01-05T10:00:00Z')
const FIRST = '0199d3a0-0000-7000-8000-000000000001'
const SECOND = '0199d3a0-0000-7000-8000-000000000002'

const bytes = (body: string) => new TextEncoder().encode(body).buffer

// As RevenueCat's docs tell a server to check it.
const signed = (body: string, at = NOW, secret = SECRET) => {
  const t = Math.floor(at.getTime() / 1000)
  return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`
}

const eventOf = (event: Record<string, unknown>) =>
  revenueCatEventOf(
    bytes(JSON.stringify({ api_version: '1.0', event: { id: 'e1', ...event } }))
  )

describe('a RevenueCat webhook', () => {
  it('is taken only with the signature of its exact body under the secret, made within five minutes', async () => {
    const body = '{"event":{"id":"e1"}}'
    const isTaken = (signature?: string, sent = body, secret = SECRET) =>
      isFromRevenueCat(bytes(sent), signature, secret, NOW)
    const minutesAgo = (minutes: number) =>
      new Date(NOW.getTime() - minutes * 60_000)

    expect(await isTaken(signed(body))).toBe(true)
    expect(await isTaken(signed(body, minutesAgo(4)))).toBe(true)
    expect(await isTaken(signed(body, minutesAgo(6)))).toBe(false)
    expect(await isTaken(signed(body, minutesAgo(-6)))).toBe(false)
    expect(await isTaken(signed(body), body.replace('e1', 'e2'))).toBe(false)
    expect(await isTaken(signed(body, NOW, 'other'))).toBe(false)
    expect(await isTaken(signed(body, NOW, ''), body, '')).toBe(false)
    expect(await isTaken()).toBe(false)
  })

  it('names every Athlete it is about, both sides of a transfer included, and no anonymous ID', () => {
    expect(
      eventOf({
        type: 'TRANSFER',
        transferred_from: ['$RCAnonymousID:abc', FIRST],
        transferred_to: [SECOND],
      })?.athleteIds
    ).toEqual([FIRST, SECOND])
    expect(
      eventOf({ type: 'NEW_ONE', app_user_id: FIRST, aliases: [FIRST] })
    ).toEqual({ id: 'e1', athleteIds: [FIRST], hadTrial: false })
    expect(eventOf({ type: 'TEST', app_user_id: FIRST })?.athleteIds).toEqual(
      []
    )
  })

  it('tells of a trial while one runs and when one is paid on', () => {
    const hadTrial = (event: Record<string, unknown>) =>
      eventOf({ app_user_id: FIRST, ...event })?.hadTrial

    expect(hadTrial({ type: 'EXPIRATION', period_type: 'TRIAL' })).toBe(true)
    expect(hadTrial({ type: 'RENEWAL', is_trial_conversion: true })).toBe(true)
    expect(hadTrial({ type: 'RENEWAL', period_type: 'NORMAL' })).toBe(false)
  })
})
