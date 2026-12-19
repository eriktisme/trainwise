import { describe, expect, it } from 'vitest'

import { OBJECTIVE_EVENTS } from './log'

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
