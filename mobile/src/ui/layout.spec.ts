import { describe, expect, it } from 'vitest'

import { itemsPerRow, rows, stacks } from './layout'

// The scales iOS reports for its default size, its largest standard size and its largest accessibility size.
const DEFAULT = 1
const EXTRA_EXTRA_EXTRA_LARGE = 1.353
const LARGEST = 3.571

describe('itemsPerRow', () => {
  it('keeps every tile on one row at the default text size', () => {
    expect(itemsPerRow(DEFAULT, 3)).toBe(3)
  })

  it('gives each tile a full row at the accessibility text sizes', () => {
    expect(itemsPerRow(1.786, 3)).toBe(1)
    expect(itemsPerRow(LARGEST, 3)).toBe(1)
  })

  it('narrows to two a row at the larger standard sizes, and never widens a layout', () => {
    expect(itemsPerRow(EXTRA_EXTRA_EXTRA_LARGE, 3)).toBe(2)
    expect(itemsPerRow(EXTRA_EXTRA_EXTRA_LARGE, 1)).toBe(1)
  })
})

describe('stacks', () => {
  it('stacks a label above its value only at the accessibility text sizes', () => {
    expect(stacks(EXTRA_EXTRA_EXTRA_LARGE)).toBe(false)
    expect(stacks(1.786)).toBe(true)
  })
})

describe('rows', () => {
  it('keeps every tile, in order, with the remainder on the last row', () => {
    expect(rows(['Fitness', 'Fatigue', 'Form'], 2)).toEqual([
      ['Fitness', 'Fatigue'],
      ['Form'],
    ])
  })
})
