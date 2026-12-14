import { describe, expect, it } from 'vitest'

import { isPieceOn, isTabOn } from './tabs'

describe('which tabs show', () => {
  it('shows the Coach for everyone, while Readiness waits for its Stage unless a development build turns it on', () => {
    expect(isTabOn('coach')).toBe(true)
    expect(isPieceOn('readiness')).toBe(false)
    expect(
      isPieceOn('readiness', { development: false, devSwitch: true })
    ).toBe(false)
    expect(isPieceOn('readiness', { development: true, devSwitch: true })).toBe(
      true
    )
  })
})
