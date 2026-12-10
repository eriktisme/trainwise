import { hyphenateSync } from 'hyphen/en-gb'

import { stacks } from './layout'

// Words of up to eight letters fit a line even at the largest text size, so they never break.
const SHORTEST_BROKEN = 9

const SOFT_HYPHEN = '­'
const WORD_JOINER = '⁠'

// A name with a dot or an @ between letters, such as Intervals.icu or an email address.
const ADDRESS = /\S*\p{L}[.@]\p{L}\S*/gu

/**
 * Words as iOS may break them at this text size. At the accessibility sizes
 * a long word, such as physiotherapist, can be wider than the screen, and
 * soft hyphens let it break between syllables, with a hyphen shown only
 * where it does. A name such as Intervals.icu never breaks: iOS hyphenates
 * on its own too, and would show "Interval-" above "s.icu", so word joiners
 * hold it together at every size.
 */
export const breakable = (text: string, fontScale: number): string =>
  (stacks(fontScale)
    ? hyphenateSync(text, { minWordLength: SHORTEST_BROKEN })
    : text
  ).replace(ADDRESS, (name) =>
    name.replaceAll(SOFT_HYPHEN, '').replace(/(.)(?=.)/gu, `$1${WORD_JOINER}`)
  )
