import { relative } from 'node:path'

import { afterAll, expect, vi } from 'vitest'

const BUDGET_MS = 10_000

const startedAt = performance.now()
const lane = vi.hoisted(() => ({ resetMs: 0 }))

// The budget leaves out emptying the lane, which dev-env owns, so it times that call.
vi.mock('@evandam93/dev-env', async (importOriginal) => {
  const devEnv = await importOriginal<typeof import('@evandam93/dev-env')>()
  return {
    ...devEnv,
    startTestEnvironment: async (
      ...args: Parameters<typeof devEnv.startTestEnvironment>
    ) => {
      const resetStartedAt = performance.now()
      try {
        return await devEnv.startTestEnvironment(...args)
      } finally {
        lane.resetMs += performance.now() - resetStartedAt
      }
    },
  }
})

const seconds = (ms: number): string => (ms / 1000).toFixed(1)

afterAll(() => {
  const file = relative(process.cwd(), expect.getState().testPath ?? '')
  const specMs = performance.now() - startedAt - lane.resetMs
  process.stdout.write(
    `${file}: spec ${seconds(specMs)} s of its ${BUDGET_MS / 1000} s budget, lane reset ${seconds(lane.resetMs)} s.\n`
  )
  if (specMs > BUDGET_MS)
    throw new Error(
      `${file} took ${seconds(specMs)} s, over the ${BUDGET_MS / 1000} s budget for an integration spec file. Make it faster or split it; backend/README.md, under Testing, says what belongs in an integration test.`
    )
})
