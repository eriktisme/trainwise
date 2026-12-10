/*
 * Where a range bar draws a Usual Range and today's value, as shares of its
 * width from 0 to 100. The range always takes the middle of the bar, with
 * room on each side, so a value just outside it still shows as outside, and
 * a value far outside stays on the bar rather than running off it.
 */
export const rangeLayout = (
  low: number,
  high: number,
  value: number
): { readonly from: number; readonly to: number; readonly at: number } => {
  const width = Math.max(high - low, Number.EPSILON)
  const min = Math.min(low - width * 0.6, value - width * 0.15)
  const max = Math.max(high + width * 0.6, value + width * 0.15)
  const share = (x: number) => ((x - min) / (max - min)) * 100
  return { from: share(low), to: share(high), at: share(value) }
}
