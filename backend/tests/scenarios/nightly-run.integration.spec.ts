import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { migratedDatabase } from '@/tests/database'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'

const NIGHTLY = '30 3 * * *'

let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', { without: ['api'] })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
})

const addMessage = async (
  kind: string,
  { relayedDaysAgo, dead }: { relayedDaysAgo: number; dead: boolean }
): Promise<void> => {
  const id = uuidv7()
  await asOwner(
    ownerUrl,
    `insert into outbox.messages (id, athlete_id, type, payload, relayed_at, dead_at)
     values ($1, $2, $3, '{}', now() - make_interval(days => $4), case when $5 then now() end)`,
    [id, uuidv7(), kind, relayedDaysAgo, dead]
  )
  if (!dead)
    await asOwner(
      ownerUrl,
      `insert into outbox.handled_messages (message_id, handled_at) values ($1, now() - make_interval(days => $2))`,
      [id, relayedDaysAgo]
    )
}

describe('the nightly run', () => {
  it('forgets messages handled weeks ago, and keeps recent and dead ones', async () => {
    await addMessage('old', { relayedDaysAgo: 30, dead: false })
    await addMessage('recent', { relayedDaysAgo: 1, dead: false })
    await addMessage('dead', { relayedDaysAgo: 30, dead: true })

    await runCron(environment, NIGHTLY)

    const left = await waitForRows(
      ownerUrl,
      'select type from outbox.messages order by type',
      (rows) => !rows.some((row) => row.type === 'old')
    )
    expect(left).toEqual([{ type: 'dead' }, { type: 'recent' }])
    const handled = await asOwner(
      ownerUrl,
      'select count(*)::int as count from outbox.handled_messages'
    )
    expect(handled).toEqual([{ count: 1 }])
  })
})
