import { describe, expect, it } from 'vitest'

import { copiedSince } from './fresh'

const CONNECTED_AT = '2026-12-07T10:00:00.000Z'

describe('copiedSince', () => {
  it('waits past Thresholds copied before a reconnect', () => {
    expect(
      copiedSince(
        { mirroredAt: new Date('2026-12-06T03:31:00Z') },
        CONNECTED_AT
      )
    ).toBe(false)
  })

  it('takes the ones copied after connecting', () => {
    expect(
      copiedSince(
        { mirroredAt: new Date('2026-12-07T10:00:04Z') },
        CONNECTED_AT
      )
    ).toBe(true)
  })
})
