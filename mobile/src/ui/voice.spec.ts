import { readdirSync, readFileSync } from 'node:fs'

import { voice } from '@repo/brand/voice'
import { describe, expect, it } from 'vitest'

// The app's own source, without the specs, whose made-up lines the athlete never sees.
const shipped = readdirSync(new URL('..', import.meta.url), {
  recursive: true,
  withFileTypes: true,
})
  .filter((entry) => entry.isFile() && /(?<!\.spec)\.tsx?$/.test(entry.name))
  .map((entry) => readFileSync(`${entry.parentPath}/${entry.name}`, 'utf8'))
  .join('\n')

// The brand book quotes these as the app's voice, so each must still be a line the app ships.
describe('the Voice examples in the brand book', () => {
  it.each(voice)('ships "$line"', ({ line }) => {
    expect(shipped).toContain(line)
  })
})
