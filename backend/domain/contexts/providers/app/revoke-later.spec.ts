import { describe, expect, it } from 'vitest'

import { httpRevoke } from '../adapters/intervals'
import { httpIntervalsCalendar } from '../adapters/intervals-calendar'
import { webCryptoSecrets } from '../adapters/secrets'
import { INTERVALS } from '../domain/connection'
import { revokeLater, sealRevocation } from './revoke-later'

const INTERVALS_URL = 'https://intervals.example'
const ACCOUNT = 'i4242'
const NOW = Date.parse('2027-01-04T12:00:00Z')

// One kept token with an event to come, and an Intervals.icu that answers deleting events with `events`.
const kept = async (events: number, passes: number) => {
  const secrets = await webCryptoSecrets('ab'.repeat(32))
  const revocation = await sealRevocation({
    athleteId: 'athlete',
    connections: {
      find: async () => ({
        provider: INTERVALS,
        providerAthleteId: ACCOUNT,
        scope: 'CALENDAR:WRITE',
        connectedAt: new Date(NOW),
        lostAt: null,
        sealedAccessToken: await secrets.sealToken('token', 'athlete'),
      }),
    },
    deliveries: async () => [
      {
        key: '2027-01-08/0',
        date: '2027-01-08',
        status: 'sent',
        failure: null,
        eventId: null,
        content: null,
      },
    ],
    secrets,
    newId: () => 'random',
    now: () => NOW,
  })
  if (revocation === undefined) throw new Error('Nothing was sealed.')
  const asked: string[] = []
  const fetcher = (async (input: URL, init: RequestInit) => {
    asked.push(`${init.method} ${input.pathname}`)
    return Response.json({}, { status: init.method === 'PUT' ? events : 200 })
  }) as typeof fetch
  const forgotten: string[] = []
  const ended = await revokeLater({
    kept: [{ ...revocation, passes }],
    forget: async (id) => {
      forgotten.push(id)
    },
    alone: (_, revoke) => revoke(),
    intervals: { revoke: httpRevoke(INTERVALS_URL, fetcher) },
    calendar: httpIntervalsCalendar(INTERVALS_URL, fetcher),
    secrets,
    budget: { reserve: async () => NOW, pauseUntil: async () => {} },
    at: NOW + 60 * 60_000,
    now: () => NOW,
    sleep: async () => {},
  })
  return { ended, asked, forgotten }
}

const REVOKED = 'DELETE /api/v1/disconnect-app'

describe('revoking a kept token', () => {
  it('names no account in any address it asks', async () => {
    const { asked } = await kept(200, 1)

    expect(asked).toEqual(['PUT /api/v1/athlete/0/events/bulk-delete', REVOKED])
  })

  it('goes on at once when its events are not there', async () => {
    const { asked, forgotten } = await kept(404, 1)

    expect(asked).toContain(REVOKED)
    expect(forgotten).toEqual(['random'])
  })

  it('tries its events in three runs, then revokes without them', async () => {
    const second = await kept(400, 2)
    const third = await kept(400, 3)

    expect(second.asked).not.toContain(REVOKED)
    expect(second.forgotten).toEqual([])
    expect(third.asked).toContain(REVOKED)
    expect(third.forgotten).toEqual(['random'])
  })
})
