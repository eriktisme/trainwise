// 1, 2, 2.5 and 5 at every power of ten, from 1 up, so any value has a round step.
const steps = function* () {
  for (let power = 1; Number.isFinite(power); power *= 10)
    for (const each of [1, 2, 2.5, 5]) yield each * power
}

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
  for (const step of steps()) {
    const lo = Math.floor(min / step) * step
    const hi = Math.max(Math.ceil(max / step) * step, lo + step)
    if ((hi - lo) / step <= most)
      return {
        lo,
        hi,
        ticks: Array.from(
          { length: Math.round((hi - lo) / step) + 1 },
          (_, index) => lo + index * step
        ),
      }
  }
  return { lo: min, hi: max, ticks: [min, max] }
}
