import { readdirSync, readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

// The engine's own source: specs, their examples and the golden scenarios may use whatever they need.
const sourcesIn = (directory: string, leaveOut: readonly string[] = []) =>
  readdirSync(directory)
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
    .filter((file) => !leaveOut.includes(file))
    .map((file) => ({
      file,
      text: readFileSync(`${directory}/${file}`, 'utf8'),
    }))

const sources = sourcesIn(__dirname, ['examples.ts'])

// What the engine shares with the phone, which keeps to the same rules.
const STRENGTH = `${__dirname}/../../../packages/strength/src`
const shared = sourcesIn(STRENGTH)

describe('the engine stays pure', () => {
  it.each([...sources, ...shared])(
    '$file imports only the engine’s own files and what it shares with the phone',
    ({ text }) => {
      const imported = [
        ...text.matchAll(/from '([^']+)'|import '([^']+)'/g),
      ].map((match) => match[1] ?? match[2])

      expect(
        imported.filter(
          (path) => !path?.startsWith('./') && path !== '@repo/strength'
        )
      ).toEqual([])
    }
  )

  it.each([...sources, ...shared])(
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
