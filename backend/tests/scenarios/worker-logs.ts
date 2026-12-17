import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterAll, beforeEach } from 'vitest'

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
 * The path is dev-env's layout: .dev-env/<target>.<mode>/<service>.log, the
 * mode named after Vitest's worker, as startTestEnvironment names the lane.
 */
afterAll(() => {
  if (!failed) return
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], {
    encoding: 'utf8',
  }).trim()
  const lane = Number(process.env.VITEST_POOL_ID ?? '1')
  const directory = join(
    root,
    '.dev-env',
    lane === 1 ? 'backend.test' : `backend.test-${lane}`
  )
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
