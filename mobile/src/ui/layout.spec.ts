import { describe, expect, it } from 'vitest'

import { itemsPerRow, rows, stacks } from './layout'

// The scales iOS reports for its default size, its largest standard size and its first and last accessibility sizes.
const DEFAULT = 1
const EXTRA_EXTRA_EXTRA_LARGE = 1.353
const ACCESSIBILITY_MEDIUM = 1.786
const LARGEST = 3.571

// The width a screen's content has on a 375-point phone, and inside a card on it.
const SCREEN = 343
const IN_A_CARD = 311

describe('itemsPerRow', () => {
  it('fits three tiles across a screen at the default text size', () => {
    expect(itemsPerRow(SCREEN, DEFAULT, 3)).toBe(3)
  })

  it('fits two inside a card, where three would break their numbers', () => {
    expect(itemsPerRow(IN_A_CARD, DEFAULT, 3)).toBe(2)
  })

  it('narrows to two a row at the largest standard text size', () => {
    expect(itemsPerRow(SCREEN, EXTRA_EXTRA_EXTRA_LARGE, 3)).toBe(2)
  })

  it('gives each tile a full row at the accessibility text sizes', () => {
    expect(itemsPerRow(SCREEN, ACCESSIBILITY_MEDIUM, 3)).toBe(1)
    expect(itemsPerRow(SCREEN, LARGEST, 3)).toBe(1)
  })

  it('never widens a layout past what it asks for', () => {
    expect(itemsPerRow(SCREEN, DEFAULT, 2)).toBe(2)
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
