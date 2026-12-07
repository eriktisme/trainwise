import { relative } from 'node:path'

import { afterAll, expect } from 'vitest'

// The clock starts once dev-env's lane-slot holds the slot; lanes.ts starts lanes outside it.
const BUDGET_MS = 10_000

const startedAt = performance.now()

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
