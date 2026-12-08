import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('../global.css', import.meta.url), 'utf8')

const themes = ['light', 'dark'].map((name) => {
  const block = css.split(`@variant ${name} {`)[1]?.split('@variant')[0] ?? ''
  const colour = (token: string) =>
    new RegExp(`--color-${token}: (#[0-9a-f]{6});`).exec(block)?.[1]
  return { name, danger: colour('danger'), background: colour('background') }
})

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255
    return channel <= 0.039_28
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)
}

const contrast = (one: string, other: string) => {
  const [lighter, darker] = [luminance(one), luminance(other)].toSorted(
    (a, b) => b - a
  )
  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05)
}

// The destructive button's label is the background colour on danger, so it must read in both themes.
describe('the danger colour', () => {
  it.each(themes)(
    'carries a label in the background colour at 4.5:1 or more, in $name',
    ({ danger, background }) => {
      expect(danger).toBeDefined()
      expect(contrast(danger ?? '', background ?? '')).toBeGreaterThanOrEqual(
        4.5
      )
    }
  )
})
