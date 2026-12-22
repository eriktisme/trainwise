import { availableParallelism, loadavg } from 'node:os'
import { relative } from 'node:path'

import { afterAll, expect, vi } from 'vitest'

const BUDGET_MS = 10_000

// Past this a file still passes, but a busy runner could push it over, so it is flagged while there is time to split it.
const WARN_MS = 7_000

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

/*
 * Runnable tasks per core over the last minute. Above 1, other work, such as
 * other worktrees' tests, Metro or a simulator, slowed this file as much as
 * its own size did, so locally the budget only warns then. CI runs on a
 * runner of its own, where the time says what the file costs, so it always fails.
 */
const loadPerCore = (): number => (loadavg()[0] ?? 0) / availableParallelism()

afterAll(() => {
  const file = relative(process.cwd(), expect.getState().testPath ?? '')
  const specMs = performance.now() - startedAt - lane.resetMs
  const load = loadPerCore()
  process.stdout.write(
    `${file}: spec ${seconds(specMs)} s of its ${BUDGET_MS / 1000} s budget, lane reset ${seconds(lane.resetMs)} s, load ${load.toFixed(1)} per core.\n`
  )
  if (specMs > WARN_MS && specMs <= BUDGET_MS) {
    const near = `${file} took ${seconds(specMs)} s, past ${WARN_MS / 1000} s of its ${BUDGET_MS / 1000} s budget, so a busy runner could fail it. Make it faster or split it before it does.`
    // A workflow command, so GitHub Actions shows it on the run's summary.
    process.stdout.write(
      process.env.GITHUB_ACTIONS === 'true'
        ? `::warning file=backend/${file},title=Integration spec near its budget::${near}\n`
        : `Warning: ${near}\n`
    )
  }
  if (specMs <= BUDGET_MS) return
  const over = `${file} took ${seconds(specMs)} s, over the ${BUDGET_MS / 1000} s budget for an integration spec file. Make it faster or split it; backend/README.md, under Testing, says what belongs in an integration test.`
  if (process.env.CI !== 'true' && load > 1) {
    process.stdout.write(
      `${over} Not failed: the machine ran ${load.toFixed(1)} tasks per core, so CI decides.\n`
    )
    return
  }
  throw new Error(over)
})
