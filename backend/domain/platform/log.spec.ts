import { describe, expect, it } from 'vitest'

import { errorIdentity, OBJECTIVE_EVENTS } from './log'

describe('errorIdentity', () => {
  it('names an error by its class and code, never its message', () => {
    const error = Object.assign(
      new Error('duplicate key value (email)=(someone@example.com)'),
      { code: '23505' }
    )

    expect(errorIdentity(error)).toBe('Error 23505')
  })

  it('follows the causes', () => {
    const error = new TypeError('fetch failed', {
      cause: Object.assign(new Error('connect refused 10.0.0.1'), {
        code: 'ECONNREFUSED',
      }),
    })

    expect(errorIdentity(error)).toBe('TypeError < Error ECONNREFUSED')
  })

  it('names at most five fields, and none that reads like a value', () => {
    const error = Object.assign(new Error('unknown shape'), {
      fields: ['a', 'b', 'c', 'd', 'Long run with Sam', 'e', 'f'],
    })

    expect(errorIdentity(error)).toBe('Error at a, b, c, d, e and 1 more')
  })
})

describe('the lines the service level objectives count', () => {
  // Grafana's rules read each by this name, so a rename stops its objective and starts its 28 days again: change one only on purpose.
  it('keep their names', () => {
    expect(Object.values(OBJECTIVE_EVENTS)).toEqual([
      'request answered',
      'command answered',
      'activity synced',
      'activities missed by webhooks',
      'workout delivery ended',
      'coach answered',
    ])
  })
})
