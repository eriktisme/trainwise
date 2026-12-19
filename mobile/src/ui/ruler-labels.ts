/*
 * Where the Forecast ruler's words go. The ruler is drawn one unit to a
 * point, so its words are as big on a 320-point phone as on any other; a
 * narrow ruler names fewer ticks rather than shrinking them.
 */

/** The size of every word on the ruler, in points: never smaller, so a narrow phone can still read it. */
export const RULER_TEXT = 13

// A generous width for one character of 13-point Inter, so two labels the estimate keeps apart never touch.
const CHARACTER = 0.62 * RULER_TEXT
const GAP = 8

/** About how wide a label is drawn, in points. */
export const labelWidth = (label: string): number => label.length * CHARACTER

export type Anchor = 'start' | 'middle' | 'end'

/** Centred on `at`, unless that would run past an edge of a ruler `width` wide, where it starts or ends at `at`. */
export const anchorAt = (at: number, label: string, width: number): Anchor => {
  const half = labelWidth(label) / 2
  return at - half < 0 ? 'start' : at + half > width ? 'end' : 'middle'
}

/**
 * The ticks to name on a ruler `width` points wide, evenly spaced: every
 * one while their labels fit, else every second, third and so on from the
 * first. Two neighbours need room for a label and a half, since one at an
 * edge starts or ends at its tick rather than centring on it.
 */
export const namedTicks = <T extends { readonly label: string }>(
  ticks: readonly T[],
  width: number
): T[] => {
  if (ticks.length < 2) return [...ticks]
  const widest = Math.max(...ticks.map(({ label }) => labelWidth(label)))
  const spacing = width / (ticks.length - 1)
  const every = Math.max(1, Math.ceil((1.5 * widest + GAP) / spacing))
  return ticks.filter((_, index) => index % every === 0)
}
