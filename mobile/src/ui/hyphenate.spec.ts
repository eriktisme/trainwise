import { describe, expect, it } from 'vitest'

import { breakable } from './hyphenate'

const SOFT_HYPHEN = '­'
const DEFAULT = 1
const LARGEST = 3.571

const ADVICE = 'Rest until a doctor or physiotherapist has looked at it.'

describe('breakable', () => {
  it('lets a long word break between its syllables at the largest text size', () => {
    const words = breakable(ADVICE, LARGEST).split(' ')
    expect(words[4]).toContain(SOFT_HYPHEN)
    expect(words[4]?.replaceAll(SOFT_HYPHEN, '')).toBe('physiotherapist')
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
