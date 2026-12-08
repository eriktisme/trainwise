import { describe, expect, it } from 'vitest'

import { INTERVALS } from '../domain/connection'
import type { Delivery } from '../domain/delivery'
import { type ClearCalendarPorts, clearCalendar } from './clear-calendar'

const ATHLETE = '01a24f65-eb1b-7129-9456-831b75cb23b9'
// Monday evening in Amsterdam.
const NOW = Date.parse('2027-01-04T18:00:00Z')

const sent = (date: string): Delivery => ({
  key: `${date}/0`,
  date,
  status: 'sent',
  failure: null,
  eventId: date,
  content: null,
})

const clearing = async (done: readonly string[]) => {
  const removed: string[] = []
  const ports: ClearCalendarPorts = {
    athleteId: ATHLETE,
    claim: async () => ({
      outcome: 'claimed',
      connectedAt: new Date(0),
      scope: 'CALENDAR:WRITE',
    }),
    deliveries: async () => [sent('2027-01-04'), sent('2027-01-05')],
    forget: async () => {},
    timeZone: async () => 'Europe/Amsterdam',
    doneOn: async (day) => done.includes(day),
    connections: {
      find: async () => ({
        provider: INTERVALS,
        providerAthleteId: 'i1',
        scope: 'CALENDAR:WRITE',
        connectedAt: new Date(0),
        lostAt: null,
        sealedAccessToken: 'sealed',
      }),
    },
    secrets: { openToken: async () => 'token' },
    calendar: {
      remove: async ({ externalIds }) => {
        removed.push(...externalIds)
        return { outcome: 'answered', value: null }
      },
    },
    budget: { reserve: async () => NOW, pauseUntil: async () => {} },
    now: () => NOW,
    sleep: async () => {},
  }
  await clearCalendar(ports)
  return removed
}

describe('clearing the calendar before the token goes', () => {
  it("deletes today's event while its Workout is still to do, and leaves it once it is done", async () => {
    expect(await clearing([])).toEqual([
      `trainwise:${ATHLETE}:2027-01-04/0`,
      `trainwise:${ATHLETE}:2027-01-05/0`,
    ])
    expect(await clearing(['2027-01-04'])).toEqual([
      `trainwise:${ATHLETE}:2027-01-05/0`,
    ])
  })
})
