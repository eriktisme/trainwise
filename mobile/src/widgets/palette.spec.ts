import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

// The widget's runtime can import nothing, so it holds the Quiet colours as values of its own.
const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8')

describe("the Today widget's colours", () => {
  it('are every one a colour of the Quiet design system', () => {
    const quiet = new Set(
      read('../../../packages/brand/src/quiet.css').match(/#[0-9a-f]{6}\b/gi)
    )
    const widget = read('./today-widget.tsx').match(/#[0-9a-f]{6}\b/gi) ?? []

    expect(widget.length).toBeGreaterThan(0)
    expect(widget.filter((colour) => !quiet.has(colour))).toEqual([])
  })
})
