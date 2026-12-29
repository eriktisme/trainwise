import * as Sentry from '@sentry/cloudflare'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { localSentry, type LocalSentry } from '@/tests/sentry'

import { DATA_COPY_PATH, streamOf } from './data-copy'
import type { ApiEnv } from './requests'
import { sentryOptions } from './sentry-options'

let sentry: LocalSentry

beforeAll(async () => {
  sentry = await localSentry()
})

afterAll(() => sentry.close())

describe('sending a Data Copy', () => {
  it('breaks the answer off when a part cannot be read, so the phone never takes it for a whole one, and tells Sentry', async () => {
    const parts = (async function* () {
      yield 'second'
      // Later than Sentry's client would have closed with an answer it takes for whole.
      await new Promise((resolve) => setTimeout(resolve, 200))
      throw new RangeError('the database went away')
    })()
    const handler: ExportedHandler<ApiEnv> = {
      fetch: () =>
        new Response(
          streamOf('first', parts, (error) => Sentry.captureException(error)),
          { headers: { 'Content-Type': 'application/json; charset=utf-8' } }
        ),
    }
    const worker = Sentry.withSentry(sentryOptions, handler)
    const waits: Promise<unknown>[] = []

    const response = await worker.fetch?.(
      new Request(`https://api.example.com${DATA_COPY_PATH}`) as Parameters<
        NonNullable<typeof handler.fetch>
      >[0],
      { SENTRY_DSN: sentry.dsn, ENVIRONMENT: 'local' } as ApiEnv,
      {
        waitUntil: (promise: Promise<unknown>) => waits.push(promise),
        passThroughOnException: () => undefined,
        props: {},
      } as unknown as ExecutionContext
    )
    const received: string[] = []
    const read = async () => {
      if (response?.body == null) return
      for await (const part of response.body)
        received.push(new TextDecoder().decode(part))
    }

    await expect(read()).rejects.toThrow()
    expect(received).toEqual(['first', 'second'])
    const { event } = await sentry.nextEvent(3000)
    expect(event.exception?.values?.at(-1)?.type).toBe('RangeError')
    await Promise.all(waits)
  })
})
