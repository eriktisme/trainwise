import { readdirSync, readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { parseColours, themes } from './theme-css'
import { describePair, measure, tokenPairs } from './token-pairs'

const colours = parseColours(
  readFileSync(new URL('../quiet.css', import.meta.url), 'utf8')
)

const measurements = themes.flatMap((theme) =>
  tokenPairs.map((pair) => measure(colours[theme], theme, pair))
)

describe('the colours the app puts on screen', () => {
  it('names only tokens quiet.css defines, in both themes', () => {
    const missing = themes.flatMap((theme) =>
      tokenPairs
        .flatMap((pair) => [pair.foreground, pair.background])
        .filter((token) => !/^#[0-9a-f]{6}$/.test(colours[theme][token] ?? ''))
        .map((token) => `${theme} ${token}`)
    )
    expect(missing).toEqual([])
  })

  // An equality, not a subset: a new failure fails, and so does a recorded gap that now passes, so the list only shrinks.
  it('meet WCAG AA everywhere but the gaps token-pairs.ts records', () => {
    const failing = measurements.filter(({ passes }) => !passes)
    const recorded = measurements.filter(
      ({ pair, theme }) => pair.knownGaps?.[theme] !== undefined
    )
    expect(failing.map(describePair)).toEqual(recorded.map(describePair))
  })
})

// iOS takes a tinted icon as a greyscale template on black, so black is that file's one colour outside the tokens.
const TINTED = 'app-icon-tinted.svg'
const BLACK = '#000000'

// The logo files are the one other place a colour is written, so each must be a Quiet token.
describe('the logo files', () => {
  it('draw only colours quiet.css defines', () => {
    const tokens = new Set(
      themes.flatMap((theme) => Object.values(colours[theme]))
    )
    const logo = new URL('../logo/', import.meta.url)
    const foreign = readdirSync(logo).flatMap((file) =>
      [...readFileSync(new URL(file, logo), 'utf8').matchAll(/#[0-9a-f]{6}/g)]
        .map(([hex]) => hex)
        .filter(
          (hex) => !tokens.has(hex) && !(file === TINTED && hex === BLACK)
        )
        .map((hex) => `${file}: ${hex}`)
    )
    expect(foreign).toEqual([])
  })
})
