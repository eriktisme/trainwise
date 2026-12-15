/** WCAG 2.2 contrast, as arithmetic over hex colours, so a spec can run it without a browser. */

/** Body text needs 4.5:1, large text and marks a reader needs to see 3:1 (WCAG 1.4.3 and 1.4.11). */
export type ContrastUse = 'body' | 'large' | 'nonText'

export const thresholds: Record<ContrastUse, number> = {
  body: 4.5,
  large: 3,
  nonText: 3,
}

const luminance = (hex: string): number => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255
    return channel <= 0.039_28
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export const contrastRatio = (one: string, other: string): number => {
  const [a, b] = [luminance(one), luminance(other)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

export const formatRatio = (ratio: number): string => `${ratio.toFixed(2)}:1`
