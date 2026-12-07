import { relative } from 'node:path'

import { afterAll, expect } from 'vitest'

/*
 * Every integration spec file finishes within this, so the suite stays fast
 * enough to run on every pull request. A file over it fails, rather than
 * warns, because a warning in a passing run is read by nobody.
 *
 * The clock starts once dev-env's lane-slot setup file holds this file's
 * slot, so waiting for another run never counts, and stops after the file's
 * last afterAll. It covers resetting the lane's data, importing the spec,
 * its hooks and its tests. Starting the lane itself is shared by every file
 * in it, so lanes.ts does that before any file runs.
 */
const BUDGET_MS = 10_000

const startedAt = performance.now()

// Registered before the spec's own hooks, so with Vitest's stacked hook order it runs after all of them.
afterAll(() => {
  const file = relative(process.cwd(), expect.getState().testPath ?? '')
  const took = performance.now() - startedAt
  const seconds = (took / 1000).toFixed(1)
  process.stdout.write(
    `${file} took ${seconds} s of its ${BUDGET_MS / 1000} s budget.\n`
  )
  if (took > BUDGET_MS)
    throw new Error(
      `${file} took ${seconds} s, over the ${BUDGET_MS / 1000} s budget for an integration spec file. Make it faster or split it; backend/README.md, under Testing, says what belongs in an integration test.`
    )
})
