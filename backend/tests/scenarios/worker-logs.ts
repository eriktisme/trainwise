import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterAll, beforeEach } from 'vitest'

import { laneLogDirectory } from '@/tests/logs'

const LINES = 150

let failed = false

beforeEach(({ onTestFailed }) => {
  onTestFailed(() => {
    failed = true
  })
})

/*
 * The Workers write to logs of their own, which the next file's lane reset
 * overwrites, so a file with a failed test prints them where CI shows it.
 */
afterAll(() => {
  if (!failed) return
  const directory = laneLogDirectory()
  if (!existsSync(directory)) return
  for (const file of readdirSync(directory).filter((name) =>
    name.endsWith('.log')
  )) {
    const lines = readFileSync(join(directory, file), 'utf8').split('\n')
    // From when the Worker was ready, past wrangler's banner of bindings.
    const ready = lines.findLastIndex((line) => line.includes('Ready on'))
    const shown = lines.slice(Math.max(ready, lines.length - LINES))
    process.stdout.write(
      `\n--- ${file}, as this file failed ---\n${shown.join('\n')}\n`
    )
  }
})
