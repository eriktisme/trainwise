import { describe, expect, it } from 'vitest'

import { itemsPerRow, rows, rowWidth, stacks } from './layout'

// The scales iOS reports for its default size, its largest standard size and its first and last accessibility sizes.
const DEFAULT = 1
const EXTRA_EXTRA_EXTRA_LARGE = 1.353
const ACCESSIBILITY_MEDIUM = 1.786
const LARGEST = 3.571

// The widths of an iPhone mini or SE, and of a standard iPhone.
const SMALL_PHONE = 375
const PHONE = 393

describe('itemsPerRow', () => {
  it('fits three tiles across a screen at the default text size', () => {
    expect(itemsPerRow(rowWidth(SMALL_PHONE, false), DEFAULT, 3)).toBe(3)
  })

  it('fits three inside a card on a standard phone', () => {
    expect(itemsPerRow(rowWidth(PHONE, true), DEFAULT, 3)).toBe(3)
  })

  it('fits two inside a card on a small phone, where three would break their numbers', () => {
    expect(itemsPerRow(rowWidth(SMALL_PHONE, true), DEFAULT, 3)).toBe(2)
  })

  it('narrows to two a row at the largest standard text size', () => {
    expect(
      itemsPerRow(rowWidth(PHONE, false), EXTRA_EXTRA_EXTRA_LARGE, 3)
    ).toBe(2)
  })

  it('gives each tile a full row at the accessibility text sizes', () => {
    expect(itemsPerRow(rowWidth(PHONE, false), ACCESSIBILITY_MEDIUM, 3)).toBe(1)
    expect(itemsPerRow(rowWidth(PHONE, false), LARGEST, 3)).toBe(1)
  })

  it('never widens a layout past what it asks for', () => {
    expect(itemsPerRow(rowWidth(PHONE, false), DEFAULT, 2)).toBe(2)
  })
})

describe('stacks', () => {
  it('stacks a label above its value only at the accessibility text sizes', () => {
    expect(stacks(EXTRA_EXTRA_EXTRA_LARGE)).toBe(false)
    expect(stacks(ACCESSIBILITY_MEDIUM)).toBe(true)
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
