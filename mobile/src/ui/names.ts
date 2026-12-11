const WORD_JOINER = '\u2060'

// A name of words joined by dots, such as Intervals.icu: never an abbreviation, part of a web or email address, or the full stop after it.
const NAME =
  /(?<![\p{L}\p{M}\p{N}.@/])\p{L}[\p{L}\p{M}\p{N}]*(?:\.[\p{L}\p{M}\p{N}]{2,})+(?![\p{L}\p{M}\p{N}@/]|\.[\p{L}\p{N}])/gu

// Between two characters of a name, but never before an accent written apart from its letter.
const BETWEEN = /(?<=[\p{L}\p{M}\p{N}.])(?=[\p{L}\p{N}.])/gu

/**
 * The text with each name such as Intervals.icu held together. At the
 * accessibility text sizes iOS breaks a word too long for the line at
 * whatever letter reaches the edge, so word joiners between its letters keep
 * a name on one line at every size, unchanged to read and to VoiceOver.
 */
export const holdNames = (text: string): string =>
  text.replace(NAME, (name) => name.replace(BETWEEN, WORD_JOINER))
