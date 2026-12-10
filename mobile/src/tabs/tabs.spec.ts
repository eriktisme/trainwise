import { describe, expect, it } from 'vitest'

import { isTabOn, STAGE, TAB_STAGES } from './tabs'

describe('which tabs show', () => {
  it('keeps the Coach off for everyone until its Stage, and on only for a development build whose switch is on', () => {
    expect(TAB_STAGES.coach).toBeGreaterThan(STAGE)
    expect(isTabOn('coach')).toBe(false)
    expect(isTabOn('coach', { development: false, coachSwitch: true })).toBe(
      false
    )
    expect(isTabOn('coach', { development: true, coachSwitch: true })).toBe(
      true
    )
    expect(isTabOn('plan', { development: true, coachSwitch: true })).toBe(
      true
    )
  })
})
