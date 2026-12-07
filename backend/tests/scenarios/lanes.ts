import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { resetTestEnvironments } from '@evandam93/dev-env'
import type { TestProject } from 'vitest/node'

const START_LANE = fileURLToPath(new URL('./start-lane.ts', import.meta.url))

const lanesFor = (maxWorkers: number): number => {
  const files = process.argv.filter((arg) =>
    arg.endsWith('.integration.spec.ts')
  ).length
  return files === 0 ? maxWorkers : Math.min(maxWorkers, files)
}

// Starts the lanes here so no file's budget pays for it, and removes them at the end.
export default async function lanes(
  project: TestProject
): Promise<() => Promise<void>> {
  const count = lanesFor(project.config.maxWorkers)
  const startedAt = performance.now()
  await Promise.all(
    Array.from({ length: count }, (_, index) =>
      promisify(execFile)(process.execPath, [START_LANE, String(index + 1)])
    )
  )
  const seconds = ((performance.now() - startedAt) / 1000).toFixed(1)
  process.stdout.write(`Started ${count} test lanes in ${seconds} s.\n`)

  return () => resetTestEnvironments({ target: 'backend' })
}
