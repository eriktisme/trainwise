import { describe, expect, it } from 'vitest'

import { isTabOn, TABS } from './tabs'

describe('which tabs show', () => {
  it('shows every tab, the Coach included', () => {
    expect(TABS.filter((tab) => !isTabOn(tab))).toEqual([])
  })
})
