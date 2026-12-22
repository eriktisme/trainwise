import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { QueuedMessage } from '@/domain/outbox'
import { TEST_CLOCK_KEY } from '@/domain/platform/test-clock'

import wrangler from '../wrangler.json' with { type: 'json' }
import worker, { type JobsEnv } from './index'

// Its inferred type drops the context, which Sentry's wrapper needs.
const handler: ExportedHandler<JobsEnv, QueuedMessage> = worker

const DAY_MS = 86_400_000
const DAYS_AHEAD = 3

const readAt = vi.hoisted((): number[] => [])

// Notes the clock where a message is handled, in place of Postgres.
vi.mock('@/domain/db/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/domain/db/connection')>()),
  connect: async () => ({
    asRelay: async () => {
      readAt.push(Date.now())
      return 'handled'
    },
    close: async () => {},
  }),
}))

// How many days ahead the jobs Worker's clock reads while it handles a message that asks for DAYS_AHEAD.
const daysAheadIn = async (environment: string): Promise<number> => {
  const ack = vi.fn()
  const message = {
    body: {
      id: '0198f000-0000-7000-8000-000000000001',
      type: 'noop',
      athleteId: '0198f000-0000-7000-8000-000000000002',
      payload: { [TEST_CLOCK_KEY]: DAYS_AHEAD },
    },
    attempts: 1,
    ack,
    retry: () => {},
  }
  await handler.queue?.(
    {
      queue: 'trainwise-messages',
      messages: [message],
    } as unknown as MessageBatch<QueuedMessage>,
    {
      ...wrangler.vars,
      ENVIRONMENT: environment,
      DATABASE_URL: 'postgres://unreached',
    } as unknown as JobsEnv,
    { waitUntil: () => {} } as unknown as ExecutionContext
  )
  expect(ack).toHaveBeenCalledOnce()
  return ((readAt[0] ?? Number.NaN) - Date.now()) / DAY_MS
}

beforeEach(() => {
  readAt.length = 0
})

describe("the jobs Worker's test clock", () => {
  it('is ignored in production, whatever a message carries', async () => {
    expect(await daysAheadIn(wrangler.vars.ENVIRONMENT)).toBeCloseTo(0)
  })

  it('is read from the message locally', async () => {
    expect(await daysAheadIn('local')).toBeCloseTo(DAYS_AHEAD)
  })
})
