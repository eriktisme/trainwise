import type { ErrorEvent } from '@sentry/cloudflare'
import { DrizzleQueryError } from 'drizzle-orm/errors'
import { describe, expect, it } from 'vitest'

import { scrubEvent } from './sentry'

const USER = 'user_2secretclerkid'
const ATHLETE = '01a24f65-eb1b-7129-9456-831b75cb23b9'

/*
 * A failed insert as drizzle throws it: its message holds the SQL and the
 * parameters, and its cause, Postgres's own error, quotes the row.
 */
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

// The event Sentry builds from it, as its SDK lays one out.
const eventOf = (error: DrizzleQueryError): ErrorEvent => ({
  type: undefined,
  message: error.message,
  exception: {
    values: [
      {
        type: 'DatabaseError',
        value: String(Reflect.get(error.cause as object, 'detail')),
      },
      { type: 'DrizzleQueryError', value: error.message },
    ],
  },
  extra: { DrizzleQueryError: { query: error.query, params: error.params } },
  contexts: {
    runtime: { name: 'cloudflare' },
    DrizzleQueryError: { params: error.params },
  },
  request: {
    method: 'GET',
    url: `https://api.example/v1/me?user=${USER}`,
    headers: { authorization: 'Bearer token' },
  },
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
      'Error < DatabaseError 23505'
    )
  })
})
