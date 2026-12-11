import { describe, expect, it } from 'vitest'

import { holdNames } from './names'

const WORD_JOINER = '\u2060'

describe('holdNames', () => {
  const HELD = 'Intervals.icu'.split('').join(WORD_JOINER)

  it('holds a name such as Intervals.icu together', () => {
    expect(holdNames('Synced from Intervals.icu daily')).toBe(
      `Synced from ${HELD} daily`
    )
  })

  it('leaves the full stop after a name free to end the sentence', () => {
    expect(holdNames('These come from Intervals.icu.')).toBe(
      `These come from ${HELD}.`
    )
  })

  it('leaves a web or email address free to break, as held whole it would be cut off', () => {
    const addresses =
      'Open intervals.icu/settings or write to help@intervals.icu'
    expect(holdNames(addresses)).toBe(addresses)
  })

  it('never puts a joiner inside a letter written with its accent apart', () => {
    const held = holdNames('Synced from Cafe\u0301s.icu daily')
    expect(held).not.toContain(`e${WORD_JOINER}\u0301`)
    expect(held.replaceAll(WORD_JOINER, '')).toBe(
      'Synced from Cafe\u0301s.icu daily'
    )
  })
})
