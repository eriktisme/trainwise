import { readdirSync, readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

// The engine's own source: specs, their examples and the golden scenarios may use whatever they need.
const sources = readdirSync(__dirname)
  .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
  .filter((file) => file !== 'examples.ts')
  .map((file) => ({
    file,
    text: readFileSync(`${__dirname}/${file}`, 'utf8'),
  }))

describe('the engine stays pure', () => {
  it.each(sources)('$file imports only the engine’s own files', ({ text }) => {
    const imported = [...text.matchAll(/from '([^']+)'|import '([^']+)'/g)].map(
      (match) => match[1] ?? match[2]
    )

    expect(imported.filter((path) => !path?.startsWith('./'))).toEqual([])
  })

  it.each(sources)(
    '$file reads no clock, randomness, network or environment',
    ({ text }) => {
      expect(
        text.match(
          /Date\.now|new Date\(\)|Math\.random|fetch\(|process\.|globalThis/g
        )
      ).toBeNull()
    }
  )
})
