const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000]

/**
 * A value axis with round ticks, at most `most` gaps between them, that
 * holds every value from `min` to `max`.
 */
export const niceAxis = (
  min: number,
  max: number,
  most = 4
): {
  readonly lo: number
  readonly hi: number
  readonly ticks: readonly number[]
} => {
  for (const step of STEPS) {
    const lo = Math.floor(min / step) * step
    const hi = Math.max(Math.ceil(max / step) * step, lo + step)
    if ((hi - lo) / step <= most)
      return {
        lo,
        hi,
        ticks: Array.from(
          { length: (hi - lo) / step + 1 },
          (_, index) => lo + index * step
        ),
      }
  }
  const step = STEPS.at(-1) ?? 1000
  const lo = Math.floor(min / step) * step
  const hi = Math.max(Math.ceil(max / step) * step, lo + step)
  return { lo, hi, ticks: [lo, hi] }
}
