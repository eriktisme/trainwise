import { describe, expect, it } from 'vitest'

import { anchorAt, labelWidth, namedTicks } from './ruler-labels'

const ticks = ['3:20', '3:30', '3:40', '3:50', '4:00', '4:10', '4:20'].map(
  (label) => ({ label })
)

describe('the Forecast ruler', () => {
  it('names fewer ticks on a narrow phone, never two that touch', () => {
    const wide = namedTicks(ticks, 600)
    const narrow = namedTicks(ticks, 150)
    const spacing = (150 / (ticks.length - 1)) * ticks.indexOf(narrow[1]!)

    expect(wide).toHaveLength(ticks.length)
    expect(narrow.length).toBeLessThan(ticks.length)
    expect(narrow[0]).toBe(ticks[0])
    expect(spacing).toBeGreaterThan(1.5 * labelWidth('3:20'))
  })

  it('keeps a Target near an edge inside the ruler', () => {
    const label = 'Target 3 h 30'

    expect(anchorAt(10, label, 288)).toBe('start')
    expect(anchorAt(144, label, 288)).toBe('middle')
    expect(anchorAt(280, label, 288)).toBe('end')
  })
})
