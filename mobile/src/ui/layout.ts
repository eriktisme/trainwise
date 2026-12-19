/*
 * How a row of things gives way as the person's text size grows, so a number
 * wraps onto its own line instead of being cut off or squeezed letter by letter.
 *
 * React Native hands screens the text size as a scale: 1 is iOS's default,
 * its three larger sizes are 1.118 to 1.353, and the five accessibility sizes,
 * turned on under Larger Text, are 1.786 to 3.571.
 */
export const ACCESSIBILITY_SIZES = 1.75

/*
 * The narrowest a stat tile can be at the default text size and still hold a
 * seven-character value, such as 64.8 km (about 78 points in its 20-point
 * type), with its padding, and the gap between tiles. All are in points.
 */
const TILE_WIDTH = 100
const TILE_GAP = 8

/*
 * What the edges take from the window's width: a Screen's padding on both
 * sides, and a Card's padding and hairline border on both sides inside it.
 * They match `px-4` in screen.tsx and `border p-4` in card.tsx.
 */
const SCREEN_INSET = 32
const CARD_INSET = 34

/** The width a row of tiles has on a window this wide, on the screen or in a card. */
export function rowWidth(windowWidth: number, inCard: boolean): number {
  return windowWidth - SCREEN_INSET - (inCard ? CARD_INSET : 0)
}

/*
 * How much a mark drawn beside a line of text, such as a check box or a
 * radio, grows with that text: in step with it up to twice its size, past
 * which it would crowd the words it marks.
 */
const MOST_MARK_SCALE = 2

/**
 * The size of a mark that is `points` big at the default text size, growing
 * no more than `most` times, such as beside words that stop growing sooner.
 */
export function markSize(
  points: number,
  fontScale: number,
  most = MOST_MARK_SCALE
): number {
  return points * Math.min(Math.max(fontScale, 1), most)
}

/**
 * How tall one line of text is that is `lineHeight` points tall at the
 * default text size and grows no more than `most` times, as iOS grows a
 * line's height in step with its type.
 */
export function lineHeight(
  points: number,
  fontScale: number,
  most = Infinity
): number {
  return points * Math.min(fontScale, most)
}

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
