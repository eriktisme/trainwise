import { startTestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { connect, type Connection } from '@/domain/db/connection'
import { localJobsUrl } from '@/domain/db/migrate-local'
import {
  handleOnce,
  hasLaterAbout,
  lastRecordedOf,
  type QueuedMessage,
  relayWaiting,
} from '@/domain/outbox'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

let ownerUrl: string
let first: Connection
let second: Connection

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', {
    without: ['api', 'jobs', 'intervals', 'console'],
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  const jobsUrl = localJobsUrl(environment.services.postgres?.address ?? '')
  first = await connect(jobsUrl)
  second = await connect(jobsUrl)
})

afterAll(async () => {
  await first.close()
  await second.close()
})

const idsOf = (batches: (readonly QueuedMessage[])[]): string[] =>
  batches.flat().map((message) => message.id)

describe('two relays at once', () => {
  it('send each message once', async () => {
    const recorded = [uuidv7(), uuidv7(), uuidv7()]
    for (const id of recorded)
      await asOwner(
        ownerUrl,
        `insert into outbox.messages (id, athlete_id, type, payload) values ($1, $2, 'noop', '{}')`,
        [id, uuidv7()]
      )
    const sentByFirst: (readonly QueuedMessage[])[] = []
    const sentBySecond: (readonly QueuedMessage[])[] = []

    // The second relay runs to its end while the first is sending.
    await relayWaiting(first, async (batch) => {
      sentByFirst.push(batch)
      await relayWaiting(second, async (overlapping) => {
        sentBySecond.push(overlapping)
      })
    })

    expect(idsOf(sentByFirst)).toEqual(recorded)
    expect(idsOf(sentBySecond)).toEqual([])
  })
})

describe('the last message of a type', () => {
  it('is the newest recorded for any Athlete, as a time', async () => {
    const newest = new Date('2026-03-02T08:00:00Z')
    for (const [type, at] of [
      ['sync activity', '2026-03-01T08:00:00Z'],
      ['sync activity', newest.toISOString()],
      ['catch up activities', '2026-03-03T08:00:00Z'],
    ])
      await asOwner(
        ownerUrl,
        `insert into outbox.messages (id, athlete_id, type, payload, created_at, relayed_at)
         values ($1, $2, $3, '{}', $4, now())`,
        [uuidv7(), uuidv7(), type, at]
      )

    expect(await lastRecordedOf(first, 'sync activity')).toEqual(newest)
  })
})

describe('a later message of the same type', () => {
  // One handled already may have read before the earlier one's change committed.
  it('covers an earlier one only while it still waits', async () => {
    const athleteId = uuidv7()
    const [own, later] = [uuidv7(), uuidv7()].map((id): QueuedMessage => ({
      id,
      type: 'noop',
      athleteId,
      payload: {},
    }))
    if (own === undefined || later === undefined) throw new Error('Two ids.')
    for (const { id } of [own, later])
      await asOwner(
        ownerUrl,
        `insert into outbox.messages (id, athlete_id, type, payload, relayed_at) values ($1, $2, 'noop', '{}', now())`,
        [id, athleteId]
      )

    const waiting = await hasLaterAbout(first, own)
    await handleOnce(first, later, async () => {})

    expect([waiting, await hasLaterAbout(first, own)]).toEqual([true, false])
  })
})
