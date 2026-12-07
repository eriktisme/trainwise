import type { ErrorEvent } from '@sentry/cloudflare'
import { DrizzleQueryError } from 'drizzle-orm/errors'
import { describe, expect, it } from 'vitest'

import { ROUTE_CONTEXT, scrubEvent } from './sentry'

const USER = 'user_2secretclerkid'
const ATHLETE = '01a24f65-eb1b-7129-9456-831b75cb23b9'

const failedInsert = () => {
  const cause = Object.assign(
    new Error('duplicate key value violates unique constraint'),
    {
      name: 'DatabaseError',
      code: '23505',
      detail: `Key (user_id)=(${USER}) already exists.`,
    }
  )
  return new DrizzleQueryError(
    'insert into "athletes"."athletes" ("id", "user_id") values ($1, $2)',
    [ATHLETE, USER],
    cause
  )
}

const eventOf = (error: DrizzleQueryError): ErrorEvent => ({
  type: undefined,
  message: error.message,
  exception: {
    values: [
      {
        type: 'DatabaseError',
        value: String(Reflect.get(error.cause as object, 'detail')),
      },
      {
        type: 'DrizzleQueryError',
        value: error.message,
        stacktrace: {
          frames: [
            {
              filename: 'index.js',
              function: 'findOrAdd',
              lineno: 12,
              colno: 4,
              in_app: true,
              module: 'adapters',
              context_line: `values ('${ATHLETE}', '${USER}')`,
              vars: { userId: USER },
            },
          ],
        },
      },
    ],
  },
  extra: { DrizzleQueryError: { query: error.query, params: error.params } },
  contexts: {
    runtime: { name: 'cloudflare' },
    trace: {
      trace_id: 'a1b2',
      span_id: 'c3d4',
      parent_span_id: 'e5f6',
      data: { 'http.url': `/v1/athletes/${ATHLETE}` },
    },
    DrizzleQueryError: { params: error.params },
    [ROUTE_CONTEXT]: { pattern: '/v1/athletes/:id' },
  },
  request: {
    method: 'GET',
    url: `https://api.example/v1/athletes/${ATHLETE}?user=${USER}`,
    headers: { authorization: 'Bearer token' },
  },
  transaction: `GET /v1/athletes/${ATHLETE}`,
  user: { id: USER },
  tags: { userId: USER },
  fingerprint: [USER],
  logentry: { message: `failed for ${USER}` },
  // consoleIntegration turns every log line into a breadcrumb.
  breadcrumbs: [
    {
      category: 'console',
      level: 'log',
      timestamp: 1,
      message: JSON.stringify({ event: 'request failed', userId: USER }),
      data: { arguments: [USER] },
    },
  ],
})

describe('scrubEvent', () => {
  it('sends no SQL, parameters or row from a failed query', () => {
    const error = failedInsert()

    const sent = JSON.stringify(scrubEvent(eventOf(error), error))

    expect(sent).not.toContain(USER)
    expect(sent).not.toContain(ATHLETE)
    expect(sent).not.toContain('insert into')
    expect(sent).not.toContain('Bearer')
  })

  it('still names the error by its class and code', () => {
    const error = failedInsert()

    const scrubbed = scrubEvent(eventOf(error), error)

    expect(scrubbed.exception?.values?.at(-1)?.value).toBe(
      'DrizzleQueryError < DatabaseError 23505'
    )
  })

  it('names the route by its pattern, not the path it was called with', () => {
    const error = failedInsert()

    const scrubbed = scrubEvent(eventOf(error), error)

    expect(scrubbed.request?.url).toBe('/v1/athletes/:id')
    expect(scrubbed.transaction).toBe('/v1/athletes/:id')
  })

  it('keeps only when and what kind of thing each breadcrumb was', () => {
    const error = failedInsert()

    const scrubbed = scrubEvent(eventOf(error), error)

    expect(scrubbed.breadcrumbs).toEqual([
      { category: 'console', level: 'log', timestamp: 1 },
    ])
  })

  it('keeps only where each stack frame ran', () => {
    const error = failedInsert()

    const scrubbed = scrubEvent(eventOf(error), error)

    expect(scrubbed.exception?.values?.at(-1)?.stacktrace?.frames).toEqual([
      {
        filename: 'index.js',
        function: 'findOrAdd',
        lineno: 12,
        colno: 4,
        in_app: true,
        module: 'adapters',
      },
    ])
  })

  it('keeps only the IDs of the trace', () => {
    const error = failedInsert()

    const scrubbed = scrubEvent(eventOf(error), error)

    expect(scrubbed.contexts?.trace).toEqual({
      trace_id: 'a1b2',
      span_id: 'c3d4',
      parent_span_id: 'e5f6',
    })
  })
})
