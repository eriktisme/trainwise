import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { FAKE_HEARTBEATS } from '@/tests/fake-intervals/better-stack'
import { migratedDatabase } from '@/tests/database'
import { asOwner, PATIENCE_MS, runCron } from '@/tests/jobs'

const HOURLY = '0 * * * *'
const NIGHTLY = '30 3 * * *'

let environment: TestEnvironment
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['jobs', 'intervals'],
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
})

const pings = async (): Promise<string[]> => {
  const url = environment.services.intervals?.url
  if (url === undefined)
    throw new Error('The fake Better Stack is not running.')
  const response = await fetch(`${url}/_fake/better-stack/pings`)
  return ((await response.json()) as { pings: string[] }).pings
}

describe("the jobs Worker's heartbeats", () => {
  it('pings the hourly heartbeat once the hourly run completes', async () => {
    await runCron(environment, HOURLY)

    expect(await pings()).toEqual([FAKE_HEARTBEATS.hourly])
  })

  it('pings no heartbeat after an hourly run that failed', async () => {
    const before = await pings()
    await asOwner(
      ownerUrl,
      'revoke select on outbox.messages from trainwise_relay'
    )
    try {
      // Its answer is the run's end, the signal that nothing more will be pinged.
      await expect(runCron(environment, HOURLY)).rejects.toThrow(/failed/)
    } finally {
      await asOwner(
        ownerUrl,
        'grant select on outbox.messages to trainwise_relay'
      )
    }

    expect(await pings()).toEqual(before)
  })

  it('pings the nightly heartbeat once the nightly run has done every step', async () => {
    await runCron(environment, NIGHTLY)

    await vi.waitFor(
      async () => expect(await pings()).toContain(FAKE_HEARTBEATS.nightly),
      { timeout: PATIENCE_MS, interval: 50 }
    )
    expect(
      (await pings()).filter((token) => token === FAKE_HEARTBEATS.nightly)
    ).toHaveLength(1)
  })
})
