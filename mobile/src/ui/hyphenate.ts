import { hyphenateSync } from 'hyphen/en-gb'

import { stacks } from './layout'

// Words of up to eight letters fit a line even at the largest text size, so they never break.
const SHORTEST_BROKEN = 9

/**
 * Words as iOS may break them at this text size. At the accessibility sizes
 * a long word, such as physiotherapist, can be wider than the screen, and
 * iOS, which React Native gives no hyphenation, then cuts it at whatever
 * letter reaches the edge. Soft hyphens let it break between syllables
 * instead, with a hyphen shown only where it does.
 */
export const breakable = (text: string, fontScale: number): string =>
  stacks(fontScale)
    ? hyphenateSync(text, { minWordLength: SHORTEST_BROKEN })
    : text
