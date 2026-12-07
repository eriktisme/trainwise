/*
 * How a row of things gives way as the person's text size grows, so a number
 * wraps onto its own line instead of being cut off or squeezed letter by letter.
 *
 * React Native hands screens the text size as a scale: 1 is iOS's default,
 * its three larger sizes are 1.118 to 1.353, and the five accessibility sizes,
 * turned on under Larger Text, are 1.786 to 3.571.
 */
const ACCESSIBILITY_SIZES = 1.75

/*
 * The narrowest a stat tile can be at the default text size and still hold a
 * seven-character value, such as 82.4 km or 3:05:12, in its 20-point type
 * with its padding, and the gap between tiles. Both are in points.
 */
const TILE_WIDTH = 108
const TILE_GAP = 8

/** Whether side-by-side parts, such as a label and its value, should stack instead. */
export function stacks(fontScale: number): boolean {
  return fontScale >= ACCESSIBILITY_SIZES
}

/**
 * How many tiles fit on a row `width` points wide, never more than `most`,
 * so a tile only shares a row while its number fits on one line.
 */
export function itemsPerRow(
  width: number,
  fontScale: number,
  most: number
): number {
  const fit = Math.floor(
    (width + TILE_GAP) / (TILE_WIDTH * fontScale + TILE_GAP)
  )
  return Math.max(1, Math.min(most, fit))
}

/** Splits items into rows of `perRow`, in order; the last row may be shorter. */
export function rows<T>(items: readonly T[], perRow: number): T[][] {
  const result: T[][] = []
  for (let start = 0; start < items.length; start += perRow)
    result.push(items.slice(start, start + perRow))
  return result
}
