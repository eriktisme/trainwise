import { errorIdentity } from '@repo/contracts'
import * as Sentry from '@sentry/cloudflare'
import type { Context } from 'hono'
import { routePath } from 'hono/route'

import { dataCopy } from '@/domain/data-copy'
import { ClerkRefused, emailsOf } from '@/domain/platform/clerk'
import { log } from '@/domain/platform/log'
import { ROUTE_CONTEXT } from '@/domain/platform/sentry'

import { asSignedInAthlete, SERVICE, type V1 } from './requests'

/** The one route whose answer is streamed as JSON. */
export const DATA_COPY_PATH = '/v1/me/data'

// Clerk named no wait, so the Athlete is asked to try again after a minute.
const RETRY_AFTER_SECONDS = 60

/*
 * Reads each part only once the one before it was sent, so a slow phone never
 * makes the Worker hold a long history. A fault after the first part breaks
 * the answer off, since its status has gone already.
 */
export const streamOf = (
  first: string,
  parts: AsyncGenerator<string>,
  onFault: (error: unknown) => void
): ReadableStream<Uint8Array> => {
  const encoder = new TextEncoder()
  return new ReadableStream<Uint8Array>(
    {
      start: (controller) => controller.enqueue(encoder.encode(first)),
      pull: async (controller) => {
        try {
          const { done, value } = await parts.next()
          if (done === true) controller.close()
          else controller.enqueue(encoder.encode(value))
        } catch (error) {
          onFault(error)
          controller.error(error)
        }
      },
      cancel: async () => {
        await parts.return(undefined)
      },
    },
    { highWaterMark: 0 }
  )
}

/** Everything TrainWise keeps about the signed-in Athlete, as domain/data-copy/README.md describes. */
export const answerDataCopy = async (c: Context<V1>) => {
  const report = (error: unknown) =>
    Sentry.captureException(error, {
      contexts: { [ROUTE_CONTEXT]: { pattern: routePath(c) } },
    })
  const found = await emailsOf(
    { apiUrl: c.env.CLERK_API_URL, secretKey: c.env.CLERK_SECRET_KEY },
    c.var.session.userId
  )
  if (found.outcome !== 'found') {
    log({
      service: SERVICE,
      event: 'data copy failed',
      reason:
        found.outcome === 'refused'
          ? `clerk refused ${found.status}`
          : 'clerk unavailable',
    })
    if (found.outcome === 'refused') report(new ClerkRefused(found.status))
    const wait =
      found.outcome === 'unavailable' ? found.retryAfterSeconds : undefined
    return c.json({ error: 'unavailable' }, 503, {
      'Retry-After': String(wait ?? RETRY_AFTER_SECONDS),
    })
  }
  const parts = dataCopy((work) => asSignedInAthlete(c, work), {
    emails: found.emails,
    verified: found.verified,
    now: new Date(),
  })
  // Read before answering, so a session no longer good or a database out of reach still gets its status.
  const first = await parts.next()
  return c.body(
    streamOf(first.value ?? '', parts, (error) => {
      log({
        service: SERVICE,
        event: 'data copy failed',
        reason: errorIdentity(error),
      })
      report(error)
    }),
    200,
    {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    }
  )
}
