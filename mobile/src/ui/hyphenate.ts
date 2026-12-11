import { hyphenateSync } from 'hyphen/en-gb'

import { stacks } from './layout'

// Words of up to eight letters fit a line even at the largest text size, so they never break.
const SHORTEST_BROKEN = 9

const WORD_JOINER = '\u2060'

// A name of words joined by dots, such as Intervals.icu: never an abbreviation, part of a web or email address, or the full stop after it.
const NAME =
  /(?<![\p{L}\p{M}\p{N}.@/])\p{L}[\p{L}\p{M}\p{N}]*(?:\.[\p{L}\p{M}\p{N}]{2,})+(?![\p{L}\p{M}\p{N}@/]|\.[\p{L}\p{N}])/gu

// Between two characters of a name, but never before an accent written apart from its letter.
const BETWEEN = /(?<=[\p{L}\p{M}\p{N}.])(?=[\p{L}\p{N}.])/gu

/**
 * Words as iOS may break them at this text size. At the accessibility sizes
 * a long word, such as physiotherapist, can be wider than the screen, and
 * soft hyphens let it break between syllables, with a hyphen shown only
 * where it does. A name such as Intervals.icu never breaks: iOS hyphenates
 * on its own too, and would show "Interval-" above "s.icu", so word joiners
 * hold it together at every size.
 */
export const breakable = (text: string, fontScale: number): string => {
  const held = text.replace(NAME, (name) => name.replace(BETWEEN, WORD_JOINER))
  return stacks(fontScale)
    ? hyphenateSync(held, { minWordLength: SHORTEST_BROKEN })
    : held
}
