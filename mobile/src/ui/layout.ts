/*
 * How a row of things gives way as the person's text size grows, so a number
 * wraps onto its own line instead of being cut off or squeezed letter by letter.
 *
 * React Native hands screens the text size as a scale: 1 is iOS's default,
 * its three larger sizes are 1.118 to 1.353, and the five accessibility sizes,
 * turned on under Larger Text, are 1.786 to 3.571.
 */
const LARGER = 1.2
const ACCESSIBILITY_SIZES = 1.75

/** Whether side-by-side parts, such as a label and its value, should stack instead. */
export function stacks(fontScale: number): boolean {
  return fontScale >= ACCESSIBILITY_SIZES
}

/** How many tiles fit on one row, given the most a layout wants at the default size. */
export function itemsPerRow(fontScale: number, most: number): number {
  if (stacks(fontScale)) return 1
  if (fontScale >= LARGER) return Math.min(most, 2)
  return most
}

/** Splits items into rows of `perRow`, in order; the last row may be shorter. */
export function rows<T>(items: readonly T[], perRow: number): T[][] {
  const result: T[][] = []
  for (let start = 0; start < items.length; start += perRow)
    result.push(items.slice(start, start + perRow))
  return result
}
