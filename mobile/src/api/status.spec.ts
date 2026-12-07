import { describe, expect, it } from 'vitest'

import { failureOf } from './status'

describe('a response that is not OK', () => {
  it('is signed out at 401, rejected for any other 4xx, and failed for a 5xx', () => {
    expect([401, 400, 404, 409, 422, 500, 503].map(failureOf)).toEqual([
      'signed out',
      'rejected',
      'rejected',
      'rejected',
      'rejected',
      'failed',
      'failed',
    ])
  })
})
