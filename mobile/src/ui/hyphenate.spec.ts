import { describe, expect, it } from 'vitest'

import { breakable } from './hyphenate'

const SOFT_HYPHEN = '­'
const DEFAULT = 1
const LARGEST = 3.571

const ADVICE = 'Rest until a doctor or physiotherapist has looked at it.'

describe('breakable', () => {
  it('lets a long word break between its syllables at the largest text size', () => {
    const broken = breakable(ADVICE, LARGEST)
    const word = broken.split(' ').find((w) => w.includes(SOFT_HYPHEN))
    expect(word?.replaceAll(SOFT_HYPHEN, '')).toBe('physiotherapist')
    expect(broken.replaceAll(SOFT_HYPHEN, '')).toBe(ADVICE)
  })

  it('leaves short words whole, as they fit a line at any size', () => {
    expect(breakable('Stop training, and see a doctor', LARGEST)).toBe(
      'Stop training, and see a doctor'
    )
  })

  it('leaves text as written at the default text size', () => {
    expect(breakable(ADVICE, DEFAULT)).toBe(ADVICE)
  })
})
