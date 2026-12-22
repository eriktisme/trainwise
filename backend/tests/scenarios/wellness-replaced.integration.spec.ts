import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { LOCAL_WEBHOOK_SECRET } from '@/tests/fake-intervals/local'
import { importing } from '@/tests/importing'
import { asOwner, PATIENCE_MS, runCron, waitForRows } from '@/tests/jobs'

const RELAY = '0 * * * *'
const DAY_MS = 24 * 60 * 60 * 1000
const USER = 'user_replaces_connection'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let athletes: ReturnType<typeof importing>
let athleteId: string
let firstConnectedAt: Date

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
  athletes = importing(environment, clerk)
  // No Activities, since each would be measured and the last test waits for that.
  await athletes.fake('/_fake/history', { count: 0 })
  await athletes.fake('/_fake/wellness', { days: 10 })
  const first = await athletes.connectAs(USER)
  athleteId = first.athleteId
  firstConnectedAt = first.connectedAt
  await athletes.importEnded(first)
})

describe('wellness asked for by a Connection since replaced', () => {
  it('stores nothing a request sent for a Connection since replaced brought back', async () => {
    await athletes.fake('/_fake/wellness/hold', {})
    await athletes.fake('/_fake/webhooks/send', {
      to: `${environment.services.api?.url}/providers/intervals/webhook`,
      secret: LOCAL_WEBHOOK_SECRET,
      events: [{ type: 'WELLNESS_UPDATED' }],
    })
    const deadline = Date.now() + PATIENCE_MS
    while ((await athletes.fake('/_fake/wellness/requests')).held !== 1) {
      if (Date.now() > deadline) throw new Error('No list was held.')
      await new Promise((resolve) => setTimeout(resolve, 20))
    }

    // What the held request brings back is the old account's, marked so it shows if stored.
    await athletes.fake('/_fake/wellness/mark', {
      account: 'i100001',
      restingHR: 99,
    })
    await athletes.fake('/_fake/athlete', { id: 'i100002' })
    const replaced = await athletes.connectAs(USER)
    await athletes.fake('/_fake/wellness/release', {})
    await waitForRows(
      ownerUrl,
      `select 1 from outbox.messages m join outbox.handled_messages h on h.message_id = m.id
       where m.athlete_id = '${athleteId}' and m.type = 'sync wellness' and m.payload->>'background' = 'false'`,
      (rows) => rows.length === 1
    )
    const marked = await asOwner(
      ownerUrl,
      `select day from wellness.measures where athlete_id = $1 and value = 99`,
      [athleteId]
    )
    await athletes.importEnded(replaced)

    expect(marked).toEqual([])
  })

  it("never carries on an Import's history for a Connection since replaced", async () => {
    // The new Connection's own Import still brings its year in behind measuring, and would store the mark below as its own.
    await waitForRows(
      ownerUrl,
      `select 1 from outbox.messages m
       left join outbox.handled_messages h on h.message_id = m.id
       where m.athlete_id = '${athleteId}' and h.message_id is null and m.dead_at is null`,
      (rows) => rows.length === 0
    )
    // A year of the first Connection's history, delivered only now, which reads with the new account's token.
    await athletes.fake('/_fake/wellness/mark', {
      account: 'i100002',
      restingHR: 77,
    })
    const id = uuidv7()
    const newest = new Date(Date.now() + DAY_MS).toISOString().slice(0, 10)
    const oldest = new Date(Date.now() + DAY_MS - 365 * DAY_MS)
      .toISOString()
      .slice(0, 10)
    await asOwner(
      ownerUrl,
      `insert into outbox.messages (id, athlete_id, type, payload) values ($1, $2, 'sync wellness', $3)`,
      [
        id,
        athleteId,
        JSON.stringify({
          window: `${oldest}/${newest}`,
          background: true,
          connectedAt: firstConnectedAt.toISOString(),
          year: 0,
        }),
      ]
    )

    await runCron(environment, RELAY)
    await waitForRows(
      ownerUrl,
      `select 1 from outbox.handled_messages where message_id = '${id}'`,
      (rows) => rows.length === 1
    )

    expect(
      await asOwner(
        ownerUrl,
        `select day from wellness.measures where athlete_id = $1 and value = 77`,
        [athleteId]
      )
    ).toEqual([])
  })
})
